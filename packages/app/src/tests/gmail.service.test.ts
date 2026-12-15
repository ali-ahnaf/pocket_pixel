import { AppDataSource } from '../db/data-source';
import { initDatabase } from '../db/init';
import { AchievementAward } from '../entities/AchievementAward.entity';
import { Expense } from '../entities/Expense.entity';
import { Tag } from '../entities/Tag.entity';
import { TransactionTag } from '../entities/TransactionTag.entity';
import { User } from '../entities/User.entity';
import { Vault } from '../entities/Vault.entity';
import { VaultGmailWatcher } from '../entities/VaultGmailWatcher.entity';
import { AppError } from '../errors/app-error';
import type { AiCredentialStore } from '../lib/ai/credential-store';
import type { GmailConnection, GmailConnectionStore } from '../lib/gmail/connection-store';
import { ImapAuthError, ImapCommandError, type ImapSession, type OpenImapSession } from '../lib/imap/client';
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
import { GamificationService } from '../services/gamification.service';
import { GmailService } from '../services/gmail.service';
import { PreferencesService } from '../services/preferences.service';
import { PendingGmailExpenseService } from '../services/pending-gmail-expense.service';
import { TransactionsService } from '../services/transactions.service';
import { VaultWatchersService } from '../services/vault-watchers.service';

// Every collaborator is built explicitly below; this keeps the real service singletons (and their native modules) out of the run.
jest.mock('../services', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock('../lib/ai/credential-store', () => ({ aiCredentialStore: {} }));
jest.mock('../lib/imap/client', () => {
  class ImapAuthError extends Error {}
  class ImapCommandError extends Error {}
  return { ImapAuthError, ImapCommandError, openImapSession: jest.fn() };
});
jest.mock('../lib/gmail/connection-store', () => ({ gmailConnectionStore: {} }));

// UTF-8 bytes as a latin1 string, the way the IMAP client hands a message over (1 char = 1 byte).
const asLatin1 = (text: string): string => encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
const at = (offsetMs: number): string => new Date(Date.now() + offsetMs).toISOString();

/** `id` is the X-GM-MSGID; the same message listed in two folders is one entry with two `folders`. */
interface FakeMessage {
  id: string;
  folders: string[];
  subject: string;
  html: string;
  internalDate?: string;
}

type FakeSession = { [K in keyof ImapSession]: jest.Mock<ReturnType<ImapSession[K]>, Parameters<ImapSession[K]>> };

const PASSWORD = 'abcdefghijklmnop';
const BANKS = 'Banks/Alerts';
const INBOX = 'INBOX';

// Real SQL against the in-memory DB (see jest.config.js); only the IMAP session and OpenRouter are faked.
describe('Gmail on device', () => {
  let userId: string;
  let catchAllVault: Vault;
  let debitVault: Vault;
  let foodTag: Tag;

  let connections: Map<string, GmailConnection>;
  let mailbox: FakeMessage[];
  let acceptedPassword: string;
  let failFullFor: string | null;
  let deletedFolders: string[];
  let receivedNow: string;
  let sessions: FakeSession[];
  let openSession: jest.Mock<ReturnType<OpenImapSession>, Parameters<OpenImapSession>>;
  let chat: jest.Mock;
  let gmail: GmailService;
  let watchers: VaultWatchersService;
  let pending: PendingGmailExpenseService;
  let templates: EmailTemplatesService;
  let preferences: PreferencesService;
  let transactions: TransactionsService;

  // A fake IMAP server over `mailbox`. UIDs are 1-based positions in `mailbox`; SEARCH SINCE ignores the date (the tests assert on the date it was given).
  const newSession = (): FakeSession => {
    let current = '';
    const inFolder = (): FakeMessage[] => mailbox.filter((m) => m.folders.includes(current));
    const uidOf = (m: FakeMessage): number => mailbox.indexOf(m) + 1;
    const toMessage = (uid: number, full: boolean): { uid: number; gmailMessageId: string; internalDate: string; raw: string } => {
      const m = mailbox[uid - 1];
      const head = ['From: alerts@bank.example', `Subject: ${m.subject}`, 'Date: Mon, 12 Oct 2026 09:30:00 +0600'];
      const lines = full ? [...head, 'Content-Type: text/html; charset=utf-8', '', asLatin1(m.html)] : [...head, '', ''];
      return { uid, gmailMessageId: m.id, internalDate: m.internalDate ?? receivedNow, raw: lines.join('\r\n') };
    };
    const session: FakeSession = {
      listFolders: jest.fn(async () => [
        { path: INBOX, selectable: true },
        { path: BANKS, selectable: true },
        { path: '[Gmail]', selectable: false },
      ]),
      examine: jest.fn(async (folder: string) => {
        if (deletedFolders.includes(folder)) throw new ImapCommandError('Unknown Mailbox');
        current = folder;
      }),
      searchSince: jest.fn(async (_date: Date) => inFolder().map(uidOf)),
      searchGmailMessageId: jest.fn(async (id: string) =>
        inFolder()
          .filter((m) => m.id === id)
          .map(uidOf),
      ),
      fetchHeaders: jest.fn(async (uids: number[]) => uids.map((uid) => toMessage(uid, false))),
      fetchFull: jest.fn(async (uid: number) => {
        if (mailbox[uid - 1]?.id === failFullFor) throw new Error('connection reset');
        return mailbox[uid - 1] ? toMessage(uid, true) : null;
      }),
      logout: jest.fn(async () => undefined),
    };
    sessions.push(session);
    return session;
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
    const store: GmailConnectionStore = {
      get: async (id) => connections.get(id) ?? null,
      set: async (id, c) => void connections.set(id, { ...c }),
      remove: async (id) => void connections.delete(id),
    };
    mailbox = [];
    acceptedPassword = PASSWORD;
    failFullFor = null;
    deletedFolders = [];
    receivedNow = new Date().toISOString();
    sessions = [];
    openSession = jest.fn(async ({ password }) => {
      if (password !== acceptedPassword) throw new ImapAuthError('rejected');
      return newSession();
    });
    chat = jest.fn();

    const aiStore: AiCredentialStore = { getApiKey: async () => 'sk-or-key', getModel: async () => 'openai/gpt-4o-mini', setApiKey: jest.fn(), setModel: jest.fn() };
    const client: OpenRouterClient = { chat, complete: jest.fn(), listModels: jest.fn(), fetchUsage: jest.fn() };
    const watcherRepo = new VaultGmailWatchersRepository();
    const pendingRepo = new PendingGmailExpenseRepository();

    const tagsRepo = new TagsRepository();
    const templatesRepo = new EmailTemplatesRepository();
    const preferencesRepo = new PreferencesRepository();
    transactions = new TransactionsService(new TransactionsRepository(), new VaultsRepository());

    gmail = new GmailService(store, watcherRepo, pendingRepo, openSession, templatesRepo, tagsRepo, transactions, new GamificationService());
    watchers = new VaultWatchersService(watcherRepo, new VaultsRepository());
    pending = new PendingGmailExpenseService(pendingRepo, tagsRepo, gmail, new AiService(aiStore, client), transactions, templatesRepo, preferencesRepo, watcherRepo, new GamificationService());
    templates = new EmailTemplatesService(templatesRepo, watcherRepo, tagsRepo);
    preferences = new PreferencesService(preferencesRepo);
  });

  // `upsert` without a watcher id adds a listener, so start every test with none.
  beforeEach(async () => {
    await AppDataSource.getRepository(VaultGmailWatcher).clear();
  });

  // Logs out the shared session so its idle timer does not outlive the test.
  afterEach(async () => {
    await gmail.disconnect(userId);
  });

  const connectAndBaseline = async (): Promise<void> => {
    await gmail.connect(userId, 'ada@gmail.com', PASSWORD);
    await gmail.sync(userId);
  };

  it('connects, then only sets the baseline on the first sync', async () => {
    expect(await gmail.getStatus(userId)).toEqual({ configured: true, connected: false, googleEmail: undefined, reconnectRequired: false });

    expect(await gmail.connect(userId, 'ada@gmail.com', 'abcd efgh ijkl mnop')).toEqual({ configured: true, connected: true, googleEmail: 'ada@gmail.com', reconnectRequired: false });
    expect(connections.get(userId)).toMatchObject({ email: 'ada@gmail.com', appPassword: PASSWORD, host: 'imap.gmail.com', syncedAt: null });
    openSession.mockClear();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: BANKS, gmailLabelName: 'Bank Alerts' });
    mailbox = [{ id: 'old', folders: [BANKS], subject: 'Old alert', html: '<p>BDT 10</p>' }];

    await gmail.sync(userId);

    expect(openSession).not.toHaveBeenCalled();
    expect(connections.get(userId)?.syncedAt).toEqual(expect.any(Number));
    expect(await pending.list(userId)).toEqual([]);
  });

  it('does not touch the network for a user who never connected', async () => {
    await gmail.sync(userId);

    expect(openSession).not.toHaveBeenCalled();
  });

  it('rejects a bad address or app password with a 401 and stores nothing', async () => {
    await expect(gmail.connect(userId, 'ada@gmail.com', 'wrong-password')).rejects.toMatchObject({ constructor: AppError, statusCode: 401, message: 'Gmail rejected that address or app password' });

    expect(connections.size).toBe(0);
    expect(await gmail.getStatus(userId)).toMatchObject({ connected: false });
  });

  it('keeps the sync baseline for the same address and resets it for a different one', async () => {
    await connectAndBaseline();
    const baseline = connections.get(userId)?.syncedAt;
    expect(baseline).toEqual(expect.any(Number));

    await gmail.connect(userId, 'Ada@Gmail.com', PASSWORD);
    expect(connections.get(userId)?.syncedAt).toBe(baseline);

    await gmail.connect(userId, 'bob@gmail.com', PASSWORD);
    expect(connections.get(userId)).toMatchObject({ email: 'bob@gmail.com', syncedAt: null });
  });

  it('disconnects by removing the stored connection', async () => {
    await connectAndBaseline();

    await gmail.disconnect(userId);

    expect(await gmail.getStatus(userId)).toMatchObject({ connected: false, googleEmail: undefined });
  });

  it('lists the selectable folders as labels', async () => {
    await connectAndBaseline();

    expect(await gmail.listLabels(userId)).toEqual([
      { id: INBOX, name: INBOX },
      { id: BANKS, name: BANKS },
    ]);
  });

  it('routes new mail to vaults by label and subject, once per message', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: BANKS, guidanceHint: 'groceries' });
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'debit', guidanceHint: '  ' });
    mailbox = [
      { id: 'm-debit', folders: [BANKS], subject: 'Card DEBIT Alert', html: '<p>BDT 450</p>' },
      { id: 'm-other', folders: [BANKS], subject: 'Statement ready', html: '<p>Hi</p>' },
      { id: 'm-unwatched', folders: [INBOX], subject: 'Debit alert', html: '<p>BDT 5</p>' },
    ];
    const syncedAt = connections.get(userId)?.syncedAt ?? 0;

    const first = await gmail.sync(userId);
    const second = await gmail.sync(userId);

    expect(first.enqueued).toBe(2);
    expect(second.enqueued).toBe(0);
    expect(second.syncedAt).toBe(connections.get(userId)?.syncedAt);

    // Both syncs share one session (connect's own check session is logged out), and only the watched folder is read, since the baseline minus the 10 minute overlap.
    const syncSessions = sessions.slice(1);
    expect(syncSessions).toHaveLength(1);
    expect(sessions[0].logout).toHaveBeenCalledTimes(1);
    expect(syncSessions[0].logout).not.toHaveBeenCalled();
    expect(syncSessions[0].examine.mock.calls).toEqual([[BANKS], [BANKS]]);
    expect(syncSessions[0].searchSince.mock.calls[0][0]).toEqual(new Date(syncedAt - 10 * 60 * 1000));

    const items = await pending.list(userId);
    expect(items.map(({ gmailMessageId, vaultName, subject, guidanceHint }) => ({ gmailMessageId, vaultName, subject, guidanceHint }))).toEqual([
      { gmailMessageId: 'm-debit', vaultName: 'Card', subject: 'Card DEBIT Alert', guidanceHint: null },
      { gmailMessageId: 'm-other', vaultName: 'Main', subject: 'Statement ready', guidanceHint: 'groceries' },
    ]);
    expect(items.map(({ receivedAt }) => receivedAt)).toEqual([receivedNow, receivedNow]);
  });

  it('skips a listener whose Gmail label was deleted and still syncs the others', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: 'Old/Label' });
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS });
    deletedFolders = ['Old/Label'];
    mailbox = [{ id: 'm-bank', folders: [BANKS], subject: 'Debit alert', html: '<p>BDT 450</p>' }];

    const result = await gmail.sync(userId);

    expect(result.enqueued).toBe(1);
    expect(result.syncedAt).toBe(connections.get(userId)?.syncedAt);
    expect((await pending.list(userId)).map((item) => item.gmailMessageId)).toContain('m-bank');
  });

  it('fails the sync and keeps the baseline when the connection drops mid-sync', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: BANKS });
    const baseline = connections.get(userId)?.syncedAt;
    openSession.mockImplementationOnce(async () => {
      const session = newSession();
      session.examine.mockRejectedValue(new Error('IMAP connection closed'));
      return session;
    });

    await expect(gmail.sync(userId)).rejects.toThrow('IMAP connection closed');
    expect(connections.get(userId)?.syncedAt).toBe(baseline);
  });

  it('re-reads the overlap window but not older mail, and a message seen again is queued once', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: BANKS });
    const syncedAt = connections.get(userId)?.syncedAt ?? 0;
    mailbox = [
      { id: 'm-ancient', folders: [BANKS], subject: 'Before the overlap', html: '<p>BDT 1</p>', internalDate: new Date(syncedAt - 20 * 60 * 1000).toISOString() },
      { id: 'm-overlap', folders: [BANKS], subject: 'Inside the overlap', html: '<p>BDT 2</p>', internalDate: new Date(syncedAt - 5 * 60 * 1000).toISOString() },
    ];

    expect(await gmail.sync(userId)).toMatchObject({ enqueued: 1 });
    expect(await gmail.sync(userId)).toMatchObject({ enqueued: 0 });

    expect((await pending.list(userId)).map((item) => item.gmailMessageId).filter((id) => id.startsWith('m-overlap') || id.startsWith('m-ancient'))).toEqual(['m-overlap']);
  });

  it('queues a message that sits in two watched folders once, under the listener with a subject filter', async () => {
    await connectAndBaseline();
    // Catch-all created first, so its folder is read first: the subject-filtered listener must still win.
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: INBOX });
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'debit' });
    mailbox = [
      { id: 'm-both', folders: [BANKS, INBOX], subject: 'Card DEBIT Alert', html: '<p>BDT 450</p>' },
      { id: 'm-inbox-only', folders: [INBOX], subject: 'Card DEBIT Alert', html: '<p>BDT 5</p>' },
    ];

    expect(await gmail.sync(userId)).toMatchObject({ enqueued: 2 });

    const items = (await pending.list(userId)).filter((i) => i.gmailMessageId === 'm-both' || i.gmailMessageId === 'm-inbox-only');
    expect(items.map(({ gmailMessageId, vaultName }) => ({ gmailMessageId, vaultName }))).toEqual([
      { gmailMessageId: 'm-both', vaultName: 'Card' },
      { gmailMessageId: 'm-inbox-only', vaultName: 'Main' },
    ]);
  });

  it('runs several listeners on one vault, each with its own settings, and edits or removes one by id', async () => {
    await connectAndBaseline();
    const debit = await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'debit', transactionDay: 5 });
    const card = await watchers.upsert(userId, debitVault.id, { gmailLabelId: INBOX, guidanceHint: 'card spend' });
    expect((await watchers.listForUser(userId)).map(({ id, gmailLabelId, subjectFilter, transactionDay }) => ({ id, gmailLabelId, subjectFilter, transactionDay }))).toEqual([
      { id: debit.id, gmailLabelId: BANKS, subjectFilter: 'debit', transactionDay: 5 },
      { id: card.id, gmailLabelId: INBOX, subjectFilter: null, transactionDay: null },
    ]);

    mailbox = [
      { id: 'm-multi-1', folders: [BANKS], subject: 'Debit alert', html: '<p>BDT 1</p>' },
      { id: 'm-multi-2', folders: [INBOX], subject: 'Card alert', html: '<p>BDT 2</p>' },
    ];
    await gmail.sync(userId);
    const items = (await pending.list(userId)).filter((i) => i.gmailMessageId.startsWith('m-multi-'));
    expect(items.map(({ gmailMessageId, vaultName, guidanceHint }) => ({ gmailMessageId, vaultName, guidanceHint }))).toEqual([
      { gmailMessageId: 'm-multi-1', vaultName: 'Card', guidanceHint: null },
      { gmailMessageId: 'm-multi-2', vaultName: 'Card', guidanceHint: 'card spend' },
    ]);

    await watchers.upsert(userId, debitVault.id, { gmailLabelId: INBOX, subjectFilter: 'card' }, card.id);
    await watchers.remove(userId, debit.id ?? '');
    expect((await watchers.listForUser(userId)).map(({ id, subjectFilter }) => ({ id, subjectFilter }))).toEqual([{ id: card.id, subjectFilter: 'card' }]);
    await expect(watchers.upsert(userId, catchAllVault.id, { gmailLabelId: INBOX }, card.id)).rejects.toMatchObject({ constructor: AppError, statusCode: 404 });
  });

  it('lists recent mail in a folder and parses a picked email outside the queue, even after it was dismissed', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'debit', guidanceHint: 'card' });
    const newer = at(2000);
    const older = at(1000);
    mailbox = [
      { id: 'm-unfiltered', folders: [BANKS], subject: 'Old statement', html: '<p>Spent 5</p>', internalDate: older },
      { id: 'm-pick', folders: [BANKS], subject: 'Debit alert', html: '<p>Spent 75 at CAFE PICK</p>', internalDate: newer },
      { id: 'm-elsewhere', folders: [INBOX], subject: 'Other', html: '<p>Hi</p>' },
    ];
    await gmail.sync(userId);
    const queued = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-pick');
    await pending.resolve(userId, queued?.id ?? '');

    // Newest first, and `limit` keeps only the newest.
    expect(await gmail.listRecentMessages(userId, BANKS)).toEqual([
      { id: 'm-pick', subject: 'Debit alert', receivedAt: newer },
      { id: 'm-unfiltered', subject: 'Old statement', receivedAt: older },
    ]);
    expect(await gmail.listRecentMessages(userId, BANKS, 1)).toEqual([{ id: 'm-pick', subject: 'Debit alert', receivedAt: newer }]);

    const email = await pending.getMessageEmail(userId, BANKS, 'm-pick');
    chat.mockResolvedValue(JSON.stringify({ matched: true, title: 'Cafe Pick', amount: 75, type: 'expense', tagIds: [], date: '2026-10-12' }));

    // Review mode saves nothing.
    expect(await pending.parseMessage(userId, BANKS, email, false)).toMatchObject({ outcome: { status: 'success' }, vaultId: debitVault.id });
    expect(await AppDataSource.getRepository(Expense).findOneBy({ userId, title: 'Cafe Pick' })).toBeNull();

    await pending.parseMessage(userId, BANKS, email, true);
    expect(await AppDataSource.getRepository(Expense).findOneByOrFail({ userId, title: 'Cafe Pick' })).toMatchObject({ vaultId: debitVault.id });
    expect((await pending.list(userId)).some((i) => i.gmailMessageId === 'm-pick')).toBe(false);

    // No subject filter matches, so the label's first listener is used.
    expect(await pending.parseMessage(userId, BANKS, await pending.getMessageEmail(userId, BANKS, 'm-unfiltered'), false)).toMatchObject({ vaultId: debitVault.id });
    await expect(pending.parseMessage(userId, INBOX, await pending.getMessageEmail(userId, INBOX, 'm-elsewhere'), true)).rejects.toMatchObject({ statusCode: 400 });
    await expect(pending.getMessageEmail(userId, BANKS, 'm-gone')).rejects.toMatchObject({ constructor: AppError, statusCode: 404 });
  });

  it('never re-enqueues a dismissed email', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: BANKS });
    mailbox = [{ id: 'm-dismiss', folders: [BANKS], subject: 'Promo', html: '<p>Sale</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-dismiss');

    await pending.resolve(userId, item?.id ?? '');
    await gmail.sync(userId);

    expect((await pending.list(userId)).some((i) => i.gmailMessageId === 'm-dismiss')).toBe(false);
  });

  it('treats a queued item whose listener was removed as gone from Gmail', async () => {
    await connectAndBaseline();
    const watcher = await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: BANKS });
    mailbox = [{ id: 'm-orphan', folders: [BANKS], subject: 'Promo', html: '<p>Sale</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-orphan');
    if (!item) throw new Error('expected a pending item');

    await watchers.remove(userId, watcher.id ?? '');

    await expect(pending.getEmail(userId, item.id)).rejects.toMatchObject({ constructor: AppError, statusCode: 404 });
  });

  it('re-fetches and decodes the email, then parses it into a transaction in the item vault', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'purchase' });
    mailbox = [{ id: 'm-buy', folders: [BANKS], subject: 'Card purchase', html: '<style>p{}</style><p>Spent ৳ 450.00 at CAFÉ&nbsp;ONE</p>' }];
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
    expect(await AppDataSource.getRepository(AchievementAward).findOneBy({ userId, achievementId: 'daily_log' })).toMatchObject({ xp: 10 });
    expect((await pending.list(userId)).some((i) => i.id === item.id)).toBe(false);
  });

  it('extracts for review without creating a transaction or resolving the item', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'purchase' });
    mailbox = [{ id: 'm-review', folders: [BANKS], subject: 'Card purchase', html: '<p>Spent 80 at CAFE REVIEW</p>' }];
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
    await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'purchase', transactionDay: 10 });
    mailbox = [{ id: 'm-late', folders: [BANKS], subject: 'Card purchase', html: '<p>Spent 450 at CAFE TWO</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-late');
    if (!item) throw new Error('expected a pending item');

    chat.mockResolvedValue(JSON.stringify({ matched: true, title: 'Cafe Two', amount: 450, type: 'expense', tagIds: [], date: '2026-10-12', isCreditCard: true }));
    expect(await pending.parse(userId, item.id, await pending.getEmail(userId, item.id))).toMatchObject({ status: 'success', parsed: { date: '2026-11-10' } });
  });

  it('keeps the item when the AI says the email is not a transaction', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: BANKS });
    mailbox = [{ id: 'm-otp', folders: [BANKS], subject: 'Your OTP', html: '<p>123456</p>' }];
    await gmail.sync(userId);
    const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-otp');
    if (!item) throw new Error('expected a pending item');
    chat.mockResolvedValue(JSON.stringify({ matched: false, title: '', amount: 0, type: 'expense', tagIds: [], date: '' }));

    expect(await pending.parse(userId, item.id, await pending.getEmail(userId, item.id))).toEqual({ status: 'unmatched' });
    expect((await pending.list(userId)).some((i) => i.id === item.id)).toBe(true);
  });

  it('flags the connection for reconnect when Gmail rejects the app password, and stops syncing', async () => {
    await connectAndBaseline();
    await watchers.upsert(userId, catchAllVault.id, { gmailLabelId: BANKS });
    acceptedPassword = 'revoked-and-replaced';

    await expect(gmail.sync(userId)).rejects.toMatchObject({ constructor: AppError, statusCode: 401 });
    expect(await gmail.getStatus(userId)).toMatchObject({ connected: false, reconnectRequired: true, googleEmail: 'ada@gmail.com' });
    expect(connections.get(userId)?.reconnectRequired).toBe(true);

    openSession.mockClear();
    await gmail.sync(userId);
    await expect(gmail.listLabels(userId)).rejects.toMatchObject({ statusCode: 401 });
    expect(openSession).not.toHaveBeenCalled();

    acceptedPassword = PASSWORD;
    expect(await gmail.connect(userId, 'ada@gmail.com', PASSWORD)).toMatchObject({ connected: true, reconnectRequired: false });
    expect(connections.get(userId)?.syncedAt).toEqual(expect.any(Number));
  });

  describe('shared IMAP session', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('reuses one session across sequential calls', async () => {
      await connectAndBaseline();
      openSession.mockClear();

      await gmail.listLabels(userId);
      await gmail.listRecentMessages(userId, BANKS);

      expect(openSession).toHaveBeenCalledTimes(1);
      expect(sessions[1].logout).not.toHaveBeenCalled();
    });

    it('runs concurrent calls one at a time on the shared session', async () => {
      await connectAndBaseline();
      let inFlight = 0;
      let overlapped = false;
      openSession.mockImplementationOnce(async () => {
        const session = newSession();
        const track =
          <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
          async (...args: A): Promise<R> => {
            inFlight += 1;
            if (inFlight > 1) overlapped = true;
            await new Promise<void>((resolve) => setImmediate(resolve));
            try {
              return await fn(...args);
            } finally {
              inFlight -= 1;
            }
          };
        session.listFolders.mockImplementation(track(session.listFolders.getMockImplementation() ?? (async () => [])));
        session.examine.mockImplementation(track(session.examine.getMockImplementation() ?? (async () => undefined)));
        return session;
      });

      await Promise.all([gmail.listLabels(userId), gmail.listRecentMessages(userId, BANKS), gmail.listLabels(userId)]);

      expect(overlapped).toBe(false);
      expect(sessions.slice(1)).toHaveLength(1);
    });

    it('retries once on a fresh session when the reused one has gone stale', async () => {
      await connectAndBaseline();
      await gmail.listLabels(userId);
      sessions[1].listFolders.mockRejectedValueOnce(new Error('socket closed'));

      expect(await gmail.listLabels(userId)).toHaveLength(2);

      expect(sessions).toHaveLength(3);
      expect(sessions[1].logout).toHaveBeenCalledTimes(1);
      expect(sessions[2].listFolders).toHaveBeenCalledTimes(1);
    });

    it('keeps the session when the server answers a command with NO', async () => {
      await connectAndBaseline();
      deletedFolders = ['Gone'];

      await expect(gmail.listRecentMessages(userId, 'Gone')).rejects.toBeInstanceOf(ImapCommandError);
      await gmail.listLabels(userId);

      expect(sessions.slice(1)).toHaveLength(1);
      expect(sessions[1].logout).not.toHaveBeenCalled();
    });

    it('flags reconnect and drops the session when Gmail rejects the app password', async () => {
      await connectAndBaseline();
      await gmail.listLabels(userId);
      sessions[1].listFolders.mockRejectedValueOnce(new ImapAuthError('rejected'));

      await expect(gmail.listLabels(userId)).rejects.toMatchObject({ constructor: AppError, statusCode: 401 });

      expect(sessions[1].logout).toHaveBeenCalledTimes(1);
      expect(connections.get(userId)?.reconnectRequired).toBe(true);
      expect(sessions).toHaveLength(2);
    });

    it('logs the session out after a minute idle', async () => {
      await connectAndBaseline();
      jest.useFakeTimers();
      await gmail.listLabels(userId);

      // The idle drop queues behind the lock, so it lands a few promise ticks after the timer fires.
      await jest.advanceTimersByTimeAsync(59 * 1000);
      expect(sessions[1].logout).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1000);
      expect(sessions[1].logout).toHaveBeenCalledTimes(1);

      await gmail.listLabels(userId);
      expect(sessions).toHaveLength(3);
    });

    it('logs the session out on disconnect', async () => {
      await connectAndBaseline();
      await gmail.listLabels(userId);

      await gmail.disconnect(userId);

      expect(sessions[1].logout).toHaveBeenCalledTimes(1);
    });

    it('waits for a command in flight before disconnect logs the session out', async () => {
      await connectAndBaseline();
      await gmail.listLabels(userId);
      let finishListing: () => void = () => undefined;
      sessions[1].listFolders.mockImplementationOnce(() => new Promise((resolve) => (finishListing = () => resolve([]))));

      const listing = gmail.listLabels(userId);
      await new Promise<void>((resolve) => setImmediate(resolve));
      const disconnecting = gmail.disconnect(userId);
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(sessions[1].logout).not.toHaveBeenCalled();

      finishListing();
      await Promise.all([listing, disconnecting]);

      expect(sessions[1].logout).toHaveBeenCalledTimes(1);
    });
  });

  it('rejects a watcher on a vault the user does not own', async () => {
    await expect(watchers.upsert(userId, 'missing-vault', { gmailLabelId: BANKS })).rejects.toMatchObject({ constructor: AppError, statusCode: 404 });
  });
  describe('email templates', () => {
    const BODY = 'Spent BDT {amount} at {merchant} on {date}.{any}';
    const alert = (merchant: string, date = '27/12/2026'): string => `<p>Spent BDT 3,450.00 at ${merchant} on ${date}. If this was not you, call 16123.</p>`;

    // A listener on the debit vault for "purchase" mail with one template (tagged FOOD, billing day 25).
    const setUpListener = async (billingDay: number | null = 25): Promise<{ watcherId: string }> => {
      const watcher = await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'purchase' });
      await templates.save(userId, watcher.id ?? '', { name: 'City Bank', body: BODY, dateFormat: 'DMY', tagIds: [foodTag.id], billingDay });
      return { watcherId: watcher.id ?? '' };
    };

    it('logs a matching email on sync with no AI call, and never twice', async () => {
      await connectAndBaseline();
      await setUpListener();
      mailbox = [{ id: 'm-tpl-1', folders: [BANKS], subject: 'Card purchase', html: alert('DARAZ BD') }];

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

    it('tags an untagged template match like the latest tagged transaction with the same title', async () => {
      await connectAndBaseline();
      const watcher = await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'purchase' });
      await templates.save(userId, watcher.id ?? '', { name: 'City Bank', body: BODY, dateFormat: 'DMY', tagIds: [], billingDay: null });
      await transactions.create(userId, { title: 'hist mart', amount: 1, type: 'expense', date: '2026-11-01', tagIds: [foodTag.id] });
      mailbox = [
        { id: 'm-hist-1', folders: [BANKS], subject: 'Card purchase', html: alert('HIST MART') },
        { id: 'm-hist-2', folders: [BANKS], subject: 'Card purchase', html: alert('NEW SHOP') },
      ];

      expect(await gmail.sync(userId)).toMatchObject({ logged: 2 });

      const tagsOf = async (title: string): Promise<string[]> => {
        const created = await AppDataSource.getRepository(Expense).findOneByOrFail({ userId, title });
        return (await AppDataSource.getRepository(TransactionTag).findBy({ transactionId: created.id })).map((link) => link.tagId);
      };
      expect(await tagsOf('HIST MART')).toEqual([foodTag.id]);
      expect(await tagsOf('NEW SHOP')).toEqual([]);
    });

    it('tags a template match from history when the user parses a queued email', async () => {
      await connectAndBaseline();
      const watcher = await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'purchase' });
      mailbox = [{ id: 'm-hist-late', folders: [BANKS], subject: 'Card purchase', html: alert('HIST CAFE', '10/12/2026') }];
      await gmail.sync(userId);
      const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-hist-late');
      if (!item) throw new Error('expected a pending item');

      await transactions.create(userId, { title: 'Hist Cafe', amount: 1, type: 'expense', date: '2026-11-01', tagIds: [foodTag.id] });
      await templates.save(userId, watcher.id ?? '', { name: 'City Bank', body: BODY, dateFormat: 'DMY', tagIds: [], billingDay: null });
      expect(await pending.parse(userId, item.id, await pending.getEmail(userId, item.id))).toMatchObject({ status: 'success', parsed: { title: 'HIST CAFE', tagIds: [foodTag.id] } });
    });

    it('keeps an email no template matches in the queue', async () => {
      await connectAndBaseline();
      await setUpListener();
      mailbox = [{ id: 'm-tpl-none', folders: [BANKS], subject: 'Card purchase', html: '<p>Your OTP is 123456</p>' }];

      expect(await gmail.sync(userId)).toMatchObject({ enqueued: 1, logged: 0 });
      expect((await pending.list(userId)).filter((item) => item.gmailMessageId === 'm-tpl-none')).toHaveLength(1);
    });

    it('reports whether a template fits a queued item', async () => {
      await connectAndBaseline();
      const bare = await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'statement' });
      const { watcherId } = await setUpListener();
      mailbox = [
        { id: 'm-flag-bare', folders: [BANKS], subject: 'Your statement', html: '<p>Hi</p>' },
        { id: 'm-flag-otp', folders: [BANKS], subject: 'Card purchase', html: '<p>Your OTP is 123456</p>' },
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
      mailbox = [{ id: 'm-tpl-boom', folders: [BANKS], subject: 'Card purchase', html: alert('BOOM CAFE') }];
      failFullFor = 'm-tpl-boom';

      expect(await gmail.sync(userId)).toMatchObject({ enqueued: 1, logged: 0 });
      expect(await AppDataSource.getRepository(Expense).findOneBy({ userId, title: 'BOOM CAFE' })).toBeNull();
    });

    it('uses a template added after the email was queued when the user parses it', async () => {
      await connectAndBaseline();
      const watcher = await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'purchase' });
      mailbox = [{ id: 'm-tpl-late', folders: [BANKS], subject: 'Card purchase', html: alert('LATE CAFE', '10/12/2026') }];
      expect(await gmail.sync(userId)).toMatchObject({ enqueued: 1, logged: 0 });
      const item = (await pending.list(userId)).find((i) => i.gmailMessageId === 'm-tpl-late');
      if (!item) throw new Error('expected a pending item');

      await templates.save(userId, watcher.id ?? '', { name: 'City Bank', body: BODY, dateFormat: 'DMY', tagIds: [], billingDay: null });
      expect(await pending.parse(userId, item.id, await pending.getEmail(userId, item.id))).toMatchObject({ status: 'success', parsed: { title: 'LATE CAFE', date: '2026-12-10', tagIds: [] } });

      expect(chat).not.toHaveBeenCalled();
      expect(await AppDataSource.getRepository(Expense).findOneBy({ userId, title: 'LATE CAFE' })).toMatchObject({ vaultId: debitVault.id });
      expect((await pending.list(userId)).some((i) => i.id === item.id)).toBe(false);
    });

    it('does not call AI for an unmatched email when the AI fallback is off, and does when it is on', async () => {
      await connectAndBaseline();
      await watchers.upsert(userId, debitVault.id, { gmailLabelId: BANKS, subjectFilter: 'purchase' });
      mailbox = [{ id: 'm-tpl-ai', folders: [BANKS], subject: 'Card purchase', html: '<p>Spent 80 at CAFE AI</p>' }];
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

    it('saves several tags on a template and keeps the rest when one is deleted', async () => {
      const { watcherId } = await setUpListener();
      const [a, b] = await AppDataSource.getRepository(Tag).save([
        { userId, name: 'MULTI A' },
        { userId, name: 'MULTI B' },
      ]);
      const saved = await templates.save(userId, watcherId, { name: 'Multi', body: BODY, dateFormat: 'DMY', tagIds: [a.id, b.id] });
      expect(saved.tagIds).toEqual([a.id, b.id]);

      await new TagsRepository().remove(a);

      expect((await templates.listForUser(userId)).find((t) => t.id === saved.id)).toMatchObject({ tagIds: [b.id] });
    });

    it('untags a template when its tag is deleted', async () => {
      const { watcherId } = await setUpListener();
      const tag = await AppDataSource.getRepository(Tag).save({ userId, name: 'TEMP' });
      const saved = await templates.save(userId, watcherId, { name: 'Tagged', body: BODY, dateFormat: 'DMY', tagIds: [tag.id] });

      await new TagsRepository().remove(tag);

      expect((await templates.listForUser(userId)).find((t) => t.id === saved.id)).toMatchObject({ tagIds: [] });
    });

    it('rejects bad templates and other users data, and soft-deletes on remove', async () => {
      const { watcherId } = await setUpListener();
      const other = await AppDataSource.getRepository(User).save({ name: 'Bob', email: 'bob@example.com', password: null });
      const otherTag = await AppDataSource.getRepository(Tag).save({ userId: other.id, name: 'THEIRS' });
      const valid = { name: 'Ok', body: BODY, dateFormat: 'DMY' as const };

      await expect(templates.save(userId, 'missing-watcher', valid)).rejects.toMatchObject({ constructor: AppError, statusCode: 404 });
      await expect(templates.save(userId, watcherId, { ...valid, tagIds: [otherTag.id] })).rejects.toMatchObject({ statusCode: 404 });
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
