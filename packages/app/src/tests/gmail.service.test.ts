import { AppDataSource } from '../db/data-source';
import { initDatabase } from '../db/init';
import { Expense } from '../entities/Expense.entity';
import { Tag } from '../entities/Tag.entity';
import { TransactionTag } from '../entities/TransactionTag.entity';
import { User } from '../entities/User.entity';
import { Vault } from '../entities/Vault.entity';
import { VaultGmailWatcher } from '../entities/VaultGmailWatcher.entity';
import { AppError } from '../errors/app-error';
import type { AiCredentialStore } from '../lib/ai/credential-store';
import type { GmailConnection, GmailConnectionStore } from '../lib/gmail/connection-store';
import type { GoogleAuth } from '../lib/gmail/google-auth';
import {
  EmailTemplatesRepository,
  PendingGmailExpenseRepository,
  PreferencesRepository,
  TagsRepository,
  TransactionsRepository,
  VaultGmailWatchersRepository,
  VaultsRepository,
} from '../repositories';
import { AiService, type OpenRouterClient } from '../services/ai.service';
import { EmailTemplatesService } from '../services/email-templates.service';
import { GMAIL_API_BASE, GmailService } from '../services/gmail.service';
import { PreferencesService } from '../services/preferences.service';
import { PendingGmailExpenseService } from '../services/pending-gmail-expense.service';
import { TransactionsService } from '../services/transactions.service';
import { VaultWatchersService } from '../services/vault-watchers.service';

// Every collaborator is built explicitly below; this keeps the real service singletons (and their native modules) out of the run.
jest.mock('../services', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock('../lib/ai/credential-store', () => ({ aiCredentialStore: {} }));
jest.mock('../lib/gmail/google-auth', () => ({ googleAuth: {} }));
jest.mock('../lib/gmail/connection-store', () => ({ gmailConnectionStore: {} }));

// Gmail's base64url of the UTF-8 bytes, built without Node's Buffer (the app's tsconfig has no Node types).
const base64Url = (value: string): string =>
  btoa(String.fromCharCode(...new TextEncoder().encode(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const json = (body: unknown, status = 200): Response => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

interface FakeMessage {
  id: string;
  labelIds: string[];
  subject: string;
  html: string;
}

// Real SQL against the in-memory DB (see jest.config.js); only Google and OpenRouter are faked.
describe('Gmail on device', () => {
  let userId: string;
  let catchAllVault: Vault;
  let debitVault: Vault;
  let foodTag: Tag;

  let connections: Map<string, GmailConnection>;
  let auth: jest.Mocked<GoogleAuth>;
  let mailbox: FakeMessage[];
  let request: jest.Mock<Promise<Response>, [string, RequestInit?]>;
  let chat: jest.Mock;
  let gmail: GmailService;
  let watchers: VaultWatchersService;
  let pending: PendingGmailExpenseService;
  let templates: EmailTemplatesService;
  let preferences: PreferencesService;

  // A fake Gmail REST API over `mailbox`. messages.list ignores `after:`; the tests assert on the query instead.
  const fakeGmail = async (url: string): Promise<Response> => {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace(new URL(GMAIL_API_BASE).pathname, '');
    if (path === '/labels') return json({ labels: [{ id: 'Label_1', name: 'Bank Alerts' }, { id: 'Label_2' }] });
    if (path === '/messages') return json({ messages: mailbox.filter((m) => m.labelIds.includes(searchParams.get('labelIds') ?? '')).map((m) => ({ id: m.id })) });

    const message = mailbox.find((m) => path === `/messages/${m.id}`);
    if (!message) return json({}, 404);
    const headers = [
      { name: 'Subject', value: message.subject },
      { name: 'From', value: 'alerts@bank.example' },
      { name: 'Date', value: 'Mon, 12 Oct 2026 09:30:00 +0600' },
    ];
    if (searchParams.get('format') === 'metadata') return json({ id: message.id, labelIds: message.labelIds, internalDate: '1791768600000', payload: { headers: headers.slice(0, 1) } });
    return json({ id: message.id, labelIds: message.labelIds, payload: { mimeType: 'multipart/alternative', headers, parts: [{ mimeType: 'text/html', body: { data: base64Url(message.html) } }] } });
  };

  beforeAll(async () => {
    await initDatabase();
    const user = await AppDataSource.getRepository(User).save({ name: 'Ada', email: 'ada@example.com', password: null });
    userId = user.id;
    const vaultRepo = AppDataSource.getRepository(Vault);
    catchAllVault = await vaultRepo.save({ userId, name: 'Main', description: '' });
    debitVault = await vaultRepo.save({ userId, name: 'Card', description: '' });
    foodTag = await AppDataSource.getRepository(Tag).save({ userId, name: 'FOOD' });
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  beforeEach(() => {
    connections = new Map();
    const store: GmailConnectionStore = { get: async (id) => connections.get(id) ?? null, set: async (id, c) => void connections.set(id, { ...c }) };
    auth = { signIn: jest.fn().mockResolvedValue('ada@gmail.com'), getAccessToken: jest.fn().mockResolvedValue('token-1'), clearAccessToken: jest.fn() };
    mailbox = [];
    request = jest.fn(fakeGmail);
    chat = jest.fn();

    const aiStore: AiCredentialStore = { getApiKey: async () => 'sk-or-key', getModel: async () => 'openai/gpt-4o-mini', setApiKey: jest.fn(), setModel: jest.fn() };
    const client: OpenRouterClient = { chat, complete: jest.fn(), listModels: jest.fn(), fetchUsage: jest.fn() };
    const watcherRepo = new VaultGmailWatchersRepository();
    const pendingRepo = new PendingGmailExpenseRepository();

    const tagsRepo = new TagsRepository();
    const templatesRepo = new EmailTemplatesRepository();
    const preferencesRepo = new PreferencesRepository();
    const transactions = new TransactionsService(new TransactionsRepository(), new VaultsRepository());

    gmail = new GmailService(auth, store, watcherRepo, pendingRepo, request as unknown as typeof fetch, templatesRepo, tagsRepo, transactions);
    watchers = new VaultWatchersService(watcherRepo, new VaultsRepository());
    pending = new PendingGmailExpenseService(pendingRepo, tagsRepo, gmail, new AiService(aiStore, client), transactions, templatesRepo, preferencesRepo);
    templates = new EmailTemplatesService(templatesRepo, watcherRepo, tagsRepo);
    preferences = new PreferencesService(preferencesRepo);
  });

  // `upsert` without a watcher id adds a listener, so start every test with none.
  beforeEach(async () => {
    await AppDataSource.getRepository(VaultGmailWatcher).clear();
  });

  const connectAndBaseline = async (): Promise<void> => {
    await gmail.connect(userId);
    await gmail.sync(userId);
  };

  it('connects, then only sets the baseline on the first sync', async () => {
    expect(await gmail.getStatus(userId)).toEqual({ configured: true, connected: false, googleEmail: undefined, reconnectRequired: false });

    expect(await gmail.connect(userId)).toEqual({ configured: true, connected: true, googleEmail: 'ada@gmail.com', reconnectRequired: false });
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: 'Label_1', gmailLabelName: 'Bank Alerts' });
    mailbox = [{ id: 'old', labelIds: ['Label_1'], subject: 'Old alert', html: '<p>BDT 10</p>' }];

    await gmail.sync(userId);

    expect(request).not.toHaveBeenCalled();
    expect(connections.get(userId)?.syncedAt).toEqual(expect.any(Number));
    expect(await pending.list(userId)).toEqual([]);
  });

  it('does not touch the network for a user who never connected', async () => {
    await gmail.sync(userId);

    expect(auth.getAccessToken).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('routes new mail to vaults by label and subject, once per message', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: 'Label_1', guidanceHint: 'groceries' });
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'debit', guidanceHint: '  ' });
    mailbox = [
      { id: 'm-debit', labelIds: ['Label_1'], subject: 'Card DEBIT Alert', html: '<p>BDT 450</p>' },
      { id: 'm-other', labelIds: ['Label_1'], subject: 'Statement ready', html: '<p>Hi</p>' },
      { id: 'm-unwatched', labelIds: ['Label_2'], subject: 'Debit alert', html: '<p>BDT 5</p>' },
    ];
    const syncedAt = connections.get(userId)?.syncedAt ?? 0;

    const first = await gmail.sync(userId);
    const second = await gmail.sync(userId);

    expect(first.enqueued).toBe(2);
    expect(second.enqueued).toBe(0);
    expect(second.syncedAt).toBe(connections.get(userId)?.syncedAt);

    const listCall = request.mock.calls.map(([url]) => url).find((url) => url.includes('/messages?'));
    expect(new URL(listCall ?? '').searchParams.get('q')).toBe(`after:${Math.floor((syncedAt - 10 * 60 * 1000) / 1000)}`);

    const items = await pending.list(userId);
    expect(items.map(({ gmailMessageId, vaultName, subject, guidanceHint }) => ({ gmailMessageId, vaultName, subject, guidanceHint }))).toEqual([
      { gmailMessageId: 'm-debit', vaultName: 'Card', subject: 'Card DEBIT Alert', guidanceHint: null },
      { gmailMessageId: 'm-other', vaultName: 'Main', subject: 'Statement ready', guidanceHint: 'groceries' },
    ]);
    expect(items.map(({ receivedAt }) => receivedAt)).toEqual(['2026-10-12T01:30:00.000Z', '2026-10-12T01:30:00.000Z']);
  });

  it('runs several listeners on one vault, each with its own settings, and edits or removes one by id', async () => {
    await connectAndBaseline();
    const debit = await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'debit', transactionDay: 5 });
    const card = await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_2', guidanceHint: 'card spend' });
    expect((await watchers.listForUser(userId)).map(({ id, gmailLabelId, subjectFilter, transactionDay }) => ({ id, gmailLabelId, subjectFilter, transactionDay }))).toEqual([
      { id: debit.id, gmailLabelId: 'Label_1', subjectFilter: 'debit', transactionDay: 5 },
      { id: card.id, gmailLabelId: 'Label_2', subjectFilter: null, transactionDay: null },
    ]);

    mailbox = [
      { id: 'm-multi-1', labelIds: ['Label_1'], subject: 'Debit alert', html: '<p>BDT 1</p>' },
      { id: 'm-multi-2', labelIds: ['Label_2'], subject: 'Card alert', html: '<p>BDT 2</p>' },
    ];
    await gmail.sync(userId);
    const items = (await pending.list(userId)).filter((i) => i.gmailMessageId.startsWith('m-multi-'));
    expect(items.map(({ gmailMessageId, vaultName, guidanceHint }) => ({ gmailMessageId, vaultName, guidanceHint }))).toEqual([
      { gmailMessageId: 'm-multi-1', vaultName: 'Card', guidanceHint: null },
      { gmailMessageId: 'm-multi-2', vaultName: 'Card', guidanceHint: 'card spend' },
    ]);

    await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_2', subjectFilter: 'card' }, card.id);
    await watchers.remove(userId, debit.id ?? '');
    expect((await watchers.listForUser(userId)).map(({ id, subjectFilter }) => ({ id, subjectFilter }))).toEqual([{ id: card.id, subjectFilter: 'card' }]);
    await expect(watchers.upsert(userId, catchAllVault.id, { gmailLabelId: 'Label_2' }, card.id)).rejects.toMatchObject({ constructor: AppError, statusCode: 404 });
  });

  it('lists recent mail on a label and parses a picked email outside the queue, even after it was dismissed', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'debit', guidanceHint: 'card' });
    mailbox = [
      { id: 'm-pick', labelIds: ['Label_1'], subject: 'Debit alert', html: '<p>Spent 75 at CAFE PICK</p>' },
      { id: 'm-unfiltered', labelIds: ['Label_1'], subject: 'Old statement', html: '<p>Spent 5</p>' },
      { id: 'm-elsewhere', labelIds: ['Label_2'], subject: 'Other', html: '<p>Hi</p>' },
    ];
    await gmail.sync(userId);
    const queued = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-pick');
    await pending.resolve(userId, queued?.id ?? '');

    const recent = await gmail.listRecentMessages(userId, 'Label_1');
    expect(recent).toEqual([
      { id: 'm-pick', subject: 'Debit alert', receivedAt: '2026-10-12T01:30:00.000Z' },
      { id: 'm-unfiltered', subject: 'Old statement', receivedAt: '2026-10-12T01:30:00.000Z' },
    ]);
    const listCall = request.mock.calls.map(([url]) => url).find((url) => url.includes('maxResults'));
    expect(new URL(listCall ?? '').searchParams.get('maxResults')).toBe('10');

    const email = await pending.getMessageEmail(userId, 'm-pick');
    chat.mockResolvedValue(JSON.stringify({ matched: true, title: 'Cafe Pick', amount: 75, type: 'expense', tagIds: [], date: '2026-10-12' }));

    // Review mode saves nothing.
    expect(await pending.parseMessage(userId, 'Label_1', email, false)).toMatchObject({ outcome: { status: 'success' }, vaultId: debitVault.id });
    expect(await AppDataSource.getRepository(Expense).findOneBy({ userId, title: 'Cafe Pick' })).toBeNull();

    await pending.parseMessage(userId, 'Label_1', email, true);
    expect(await AppDataSource.getRepository(Expense).findOneByOrFail({ userId, title: 'Cafe Pick' })).toMatchObject({ vaultId: debitVault.id });
    expect((await pending.list(userId)).some((i) => i.gmailMessageId === 'm-pick')).toBe(false);

    // No subject filter matches, so the label's first listener is used.
    expect(await pending.parseMessage(userId, 'Label_1', await pending.getMessageEmail(userId, 'm-unfiltered'), false)).toMatchObject({ vaultId: debitVault.id });
    await expect(pending.parseMessage(userId, 'Label_2', await pending.getMessageEmail(userId, 'm-elsewhere'), true)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('never re-enqueues a dismissed email', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: 'Label_1' });
    mailbox = [{ id: 'm-dismiss', labelIds: ['Label_1'], subject: 'Promo', html: '<p>Sale</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-dismiss');

    await pending.resolve(userId, item?.id ?? '');
    await gmail.sync(userId);

    expect((await pending.list(userId)).some((i) => i.gmailMessageId === 'm-dismiss')).toBe(false);
  });

  it('re-fetches and decodes the email, then parses it into a transaction in the item vault', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'purchase' });
    mailbox = [{ id: 'm-buy', labelIds: ['Label_1'], subject: 'Card purchase', html: '<style>p{}</style><p>Spent ৳ 450.00 at CAFÉ&nbsp;ONE</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-buy');
    if (!item) throw new Error('expected a pending item');

    const email = await pending.getEmail(userId, item.id);
    expect(email).toEqual({ from: 'alerts@bank.example', subject: 'Card purchase', bodyText: 'Spent ৳ 450.00 at CAFÉ ONE', emailDate: 'Mon, 12 Oct 2026 09:30:00 +0600' });

    chat.mockResolvedValue(JSON.stringify({ matched: true, title: 'Cafe One', amount: 450, type: 'expense', tagIds: [foodTag.id, 'invented'], date: '2026-10-12' }));
    expect(await pending.parse(userId, item.id, email)).toMatchObject({ status: 'success' });

    const created = await AppDataSource.getRepository(Expense).findOneByOrFail({ userId, title: 'Cafe One' });
    expect(created).toMatchObject({ vaultId: debitVault.id, type: 'expense', date: '2026-10-12' });
    expect(Number(created.amount)).toBe(450);
    expect((await pending.list(userId)).some((i) => i.id === item.id)).toBe(false);
  });

  it('extracts for review without creating a transaction or resolving the item', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'purchase' });
    mailbox = [{ id: 'm-review', labelIds: ['Label_1'], subject: 'Card purchase', html: '<p>Spent 80 at CAFE REVIEW</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-review');
    if (!item) throw new Error('expected a pending item');

    chat.mockResolvedValue(JSON.stringify({ matched: true, title: 'Cafe Review', amount: 80, type: 'expense', tagIds: [], date: '2026-10-12' }));
    expect(await pending.extract(userId, item.id, await pending.getEmail(userId, item.id))).toMatchObject({ status: 'success', parsed: { title: 'Cafe Review', amount: 80 } });

    expect(await AppDataSource.getRepository(Expense).findOneBy({ userId, title: 'Cafe Review' })).toBeNull();
    expect((await pending.list(userId)).some((i) => i.id === item.id)).toBe(true);
  });

  it("books a credit card transaction after the billing day on the watcher's billing day of the next month", async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'purchase', transactionDay: 10 });
    mailbox = [{ id: 'm-late', labelIds: ['Label_1'], subject: 'Card purchase', html: '<p>Spent 450 at CAFE TWO</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-late');
    if (!item) throw new Error('expected a pending item');

    chat.mockResolvedValue(JSON.stringify({ matched: true, title: 'Cafe Two', amount: 450, type: 'expense', tagIds: [], date: '2026-10-12', isCreditCard: true }));
    expect(await pending.parse(userId, item.id, await pending.getEmail(userId, item.id))).toMatchObject({ status: 'success', parsed: { date: '2026-11-10' } });
  });

  it('keeps the item when the AI says the email is not a transaction', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: 'Label_1' });
    mailbox = [{ id: 'm-otp', labelIds: ['Label_1'], subject: 'Your OTP', html: '<p>123456</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-otp');
    if (!item) throw new Error('expected a pending item');
    chat.mockResolvedValue(JSON.stringify({ matched: false, title: '', amount: 0, type: 'expense', tagIds: [], date: '' }));

    expect(await pending.parse(userId, item.id, await pending.getEmail(userId, item.id))).toEqual({ status: 'unmatched' });
    expect((await pending.list(userId)).some((i) => i.id === item.id)).toBe(true);
  });

  it('retries once with a fresh token when Gmail answers 401', async () => {
    await gmail.connect(userId);
    auth.getAccessToken.mockResolvedValueOnce('stale').mockResolvedValueOnce('fresh');
    request.mockResolvedValueOnce(json({}, 401));

    expect(await gmail.listLabels(userId)).toEqual([{ id: 'Label_1', name: 'Bank Alerts' }]);
    expect(auth.clearAccessToken).toHaveBeenCalledWith('stale');
    expect(request.mock.calls[1][1]).toEqual({ headers: { Authorization: 'Bearer fresh' } });
  });

  it('flags the connection for reconnect when Google stops issuing tokens, and stops syncing', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: 'Label_1' });
    auth.getAccessToken.mockResolvedValue(null);

    await expect(gmail.sync(userId)).rejects.toMatchObject({ constructor: AppError, statusCode: 401 });
    expect(await gmail.getStatus(userId)).toMatchObject({ connected: false, reconnectRequired: true, googleEmail: 'ada@gmail.com' });

    auth.getAccessToken.mockClear();
    await gmail.sync(userId);
    expect(auth.getAccessToken).not.toHaveBeenCalled();

    expect(await gmail.connect(userId)).toMatchObject({ connected: true, reconnectRequired: false });
  });

  it('rejects a watcher on a vault the user does not own', async () => {
    await expect(watchers.upsert(userId, 'missing-vault', { gmailLabelId: 'Label_1' })).rejects.toMatchObject({ constructor: AppError, statusCode: 404 });
  });
  describe('email templates', () => {
    const BODY = 'Spent BDT {amount} at {merchant} on {date}.{any}';
    const alert = (merchant: string, date = '27/12/2026'): string => `<p>Spent BDT 3,450.00 at ${merchant} on ${date}. If this was not you, call 16123.</p>`;

    // A listener on the debit vault for "purchase" mail with one template (tagged FOOD, billing day 25).
    const setUpListener = async (billingDay: number | null = 25): Promise<{ watcherId: string }> => {
      const watcher = await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'purchase' });
      await templates.save(userId, watcher.id ?? '', { name: 'City Bank', body: BODY, dateFormat: 'DMY', tagId: foodTag.id, billingDay });
      return { watcherId: watcher.id ?? '' };
    };

    it('logs a matching email on sync with no AI call, and never twice', async () => {
      await connectAndBaseline();
      await setUpListener();
      mailbox = [{ id: 'm-tpl-1', labelIds: ['Label_1'], subject: 'Card purchase', html: alert('DARAZ BD') }];

      const first = await gmail.sync(userId);
      const second = await gmail.sync(userId);

      expect(first).toMatchObject({ enqueued: 0, logged: 1 });
      expect(second).toMatchObject({ enqueued: 0, logged: 0 });
      expect(chat).not.toHaveBeenCalled();
      expect((await pending.list(userId)).some((item) => item.gmailMessageId === 'm-tpl-1')).toBe(false);

      const created = await AppDataSource.getRepository(Expense).findBy({ userId, title: 'DARAZ BD' });
      expect(created).toHaveLength(1);
      // 27 Dec is after the billing day 25, so it books on 25 Jan.
      expect(created[0]).toMatchObject({ vaultId: debitVault.id, type: 'expense', date: '2027-01-25' });
      expect(Number(created[0].amount)).toBe(3450);
      expect((await AppDataSource.getRepository(TransactionTag).findBy({ transactionId: created[0].id })).map((link) => link.tagId)).toEqual([foodTag.id]);
    });

    it('keeps an email no template matches in the queue', async () => {
      await connectAndBaseline();
      await setUpListener();
      mailbox = [{ id: 'm-tpl-none', labelIds: ['Label_1'], subject: 'Card purchase', html: '<p>Your OTP is 123456</p>' }];

      expect(await gmail.sync(userId)).toMatchObject({ enqueued: 1, logged: 0 });
      expect((await pending.list(userId)).filter((item) => item.gmailMessageId === 'm-tpl-none')).toHaveLength(1);
    });

    it('reports whether a template fits a queued item', async () => {
      await connectAndBaseline();
      const bare = await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'statement' });
      const { watcherId } = await setUpListener();
      mailbox = [
        { id: 'm-flag-bare', labelIds: ['Label_1'], subject: 'Your statement', html: '<p>Hi</p>' },
        { id: 'm-flag-otp', labelIds: ['Label_1'], subject: 'Card purchase', html: '<p>Your OTP is 123456</p>' },
      ];
      await gmail.sync(userId);

      const items = await pending.list(userId);
      const bareItem = items.find((i) => i.gmailMessageId === 'm-flag-bare');
      const otpItem = items.find((i) => i.gmailMessageId === 'm-flag-otp');
      if (!bareItem || !otpItem) throw new Error('expected pending items');
      expect(bareItem.watcherId).toBe(bare.id);
      expect(otpItem.watcherId).toBe(watcherId);

      // No template on the listener, and a template that does not fit the email.
      expect(await pending.hasMatchingTemplate(userId, bareItem.id, await pending.getEmail(userId, bareItem.id))).toBe(false);
      expect(await pending.hasMatchingTemplate(userId, otpItem.id, await pending.getEmail(userId, otpItem.id))).toBe(false);
      expect(await pending.hasMatchingTemplate(userId, otpItem.id, { from: '', subject: '', bodyText: 'Spent BDT 10 at SHOP on 01/12/2026. Bye', emailDate: '2026-12-01T00:00:00.000Z' })).toBe(true);
    });

    it('leaves the item queued and finishes the sync when the full fetch fails', async () => {
      await connectAndBaseline();
      await setUpListener();
      mailbox = [{ id: 'm-tpl-boom', labelIds: ['Label_1'], subject: 'Card purchase', html: alert('BOOM CAFE') }];
      request.mockImplementation(async (url) => (url.includes('/messages/m-tpl-boom?format=full') ? json({}, 500) : fakeGmail(url)));

      expect(await gmail.sync(userId)).toMatchObject({ enqueued: 1, logged: 0 });
      expect(await AppDataSource.getRepository(Expense).findOneBy({ userId, title: 'BOOM CAFE' })).toBeNull();
    });

    it('uses a template added after the email was queued when the user parses it', async () => {
      await connectAndBaseline();
      const watcher = await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'purchase' });
      mailbox = [{ id: 'm-tpl-late', labelIds: ['Label_1'], subject: 'Card purchase', html: alert('LATE CAFE', '10/12/2026') }];
      expect(await gmail.sync(userId)).toMatchObject({ enqueued: 1, logged: 0 });
      const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-tpl-late');
      if (!item) throw new Error('expected a pending item');

      await templates.save(userId, watcher.id ?? '', { name: 'City Bank', body: BODY, dateFormat: 'DMY', tagId: null, billingDay: null });
      expect(await pending.parse(userId, item.id, await pending.getEmail(userId, item.id))).toMatchObject({ status: 'success', parsed: { title: 'LATE CAFE', date: '2026-12-10', tagIds: [] } });

      expect(chat).not.toHaveBeenCalled();
      expect(await AppDataSource.getRepository(Expense).findOneBy({ userId, title: 'LATE CAFE' })).toMatchObject({ vaultId: debitVault.id });
      expect((await pending.list(userId)).some((i) => i.id === item.id)).toBe(false);
    });

    it('does not call AI for an unmatched email when the AI fallback is off, and does when it is on', async () => {
      await connectAndBaseline();
      await watchers.upsert(userId, debitVault.id, { gmailLabelId: 'Label_1', subjectFilter: 'purchase' });
      mailbox = [{ id: 'm-tpl-ai', labelIds: ['Label_1'], subject: 'Card purchase', html: '<p>Spent 80 at CAFE AI</p>' }];
      await gmail.sync(userId);
      const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-tpl-ai');
      if (!item) throw new Error('expected a pending item');
      const email = await pending.getEmail(userId, item.id);
      chat.mockResolvedValue(JSON.stringify({ matched: true, title: 'Cafe AI', amount: 80, type: 'expense', tagIds: [], date: '2026-10-12' }));

      await preferences.update(userId, { aiFallbackEnabled: false });
      expect(await pending.extract(userId, item.id, email)).toEqual({ status: 'unmatched' });
      expect(chat).not.toHaveBeenCalled();

      await preferences.update(userId, { aiFallbackEnabled: true });
      expect(await pending.extract(userId, item.id, email)).toMatchObject({ status: 'success', parsed: { title: 'Cafe AI' } });
      expect(chat).toHaveBeenCalledTimes(1);
    });

    it('defaults the AI fallback to on', async () => {
      expect((await preferences.getOrCreate(userId)).aiFallbackEnabled).toBe(true);
    });

    it('untags a template when its tag is deleted', async () => {
      const { watcherId } = await setUpListener();
      const tag = await AppDataSource.getRepository(Tag).save({ userId, name: 'TEMP' });
      const saved = await templates.save(userId, watcherId, { name: 'Tagged', body: BODY, dateFormat: 'DMY', tagId: tag.id });

      await new TagsRepository().remove(tag);

      expect((await templates.listForUser(userId)).find((t) => t.id === saved.id)).toMatchObject({ tagId: null });
    });

    it('rejects bad templates and other users data, and soft-deletes on remove', async () => {
      const { watcherId } = await setUpListener();
      const other = await AppDataSource.getRepository(User).save({ name: 'Bob', email: 'bob@example.com', password: null });
      const otherTag = await AppDataSource.getRepository(Tag).save({ userId: other.id, name: 'THEIRS' });
      const valid = { name: 'Ok', body: BODY, dateFormat: 'DMY' as const };

      await expect(templates.save(userId, 'missing-watcher', valid)).rejects.toMatchObject({ constructor: AppError, statusCode: 404 });
      await expect(templates.save(userId, watcherId, { ...valid, tagId: otherTag.id })).rejects.toMatchObject({ statusCode: 404 });
      await expect(templates.save(userId, watcherId, { ...valid, body: 'Paid on {date}.' })).rejects.toMatchObject({ statusCode: 400 });
      await expect(templates.save(userId, watcherId, { ...valid, name: '  ' })).rejects.toMatchObject({ statusCode: 400 });
      await expect(templates.save(userId, watcherId, { ...valid, billingDay: 32 })).rejects.toMatchObject({ statusCode: 400 });
      await expect(templates.save(userId, watcherId, { ...valid, type: 'transfer' as never })).rejects.toMatchObject({ statusCode: 400 });
      await expect(templates.save(userId, watcherId, valid, 'missing-template')).rejects.toMatchObject({ statusCode: 404 });

      const kept = (await templates.listForUser(userId)).find((t) => t.watcherId === watcherId);
      if (!kept) throw new Error('expected the listener template');
      await templates.remove(userId, kept.id);
      expect((await templates.listForUser(userId)).some((t) => t.id === kept.id)).toBe(false);
    });
  });
});
