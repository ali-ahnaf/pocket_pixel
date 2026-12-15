import { AppDataSource } from '../db/data-source';
import { initDatabase } from '../db/init';
import { AchievementAward } from '../entities/AchievementAward.entity';
import { Expense } from '../entities/Expense.entity';
import { Tag } from '../entities/Tag.entity';
import { TransactionTag } from '../entities/TransactionTag.entity';
import { PendingGmailExpense } from '../entities/PendingGmailExpense.entity';
import { User } from '../entities/User.entity';
import { Vault } from '../entities/Vault.entity';
import { VaultGmailWatcher } from '../entities/VaultGmailWatcher.entity';
import type { AiService } from '../services/ai.service';
import type { GmailService } from '../services/gmail.service';
import type { InboxSms, SmsCursorStore, SmsInbox } from '../lib/sms/inbox';
import {
  EmailTemplatesRepository,
  PendingGmailExpenseRepository,
  PreferencesRepository,
  TagsRepository,
  TransactionsRepository,
  VaultGmailWatchersRepository,
  VaultsRepository,
} from '../repositories';
import { EmailTemplatesService } from '../services/email-templates.service';
import { PendingGmailExpenseService } from '../services/pending-gmail-expense.service';
import { GamificationService } from '../services/gamification.service';
import { SmsService } from '../services/sms.service';
import { TransactionsService } from '../services/transactions.service';
import { VaultWatchersService } from '../services/vault-watchers.service';

// Every collaborator is built explicitly below; this keeps the real service singletons (and their native modules) out of the run.
jest.mock('../services', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock('../lib/sms/inbox', () => ({ smsInbox: {}, smsCursorStore: {} }));

const NOW = Date.UTC(2026, 11, 14, 9, 0);

// Real SQL against the in-memory DB (see jest.config.js); only the phone's inbox and the cursor store are faked.
describe('SMS on device', () => {
  let userId: string;
  let cardVault: Vault;
  let walletVault: Vault;

  let inboxMessages: InboxSms[];
  let permitted: boolean;
  let cursor: number | null;
  let sms: SmsService;
  let watchers: VaultWatchersService;
  let templates: EmailTemplatesService;
  let pending: PendingGmailExpenseService;
  let watcherRepo: VaultGmailWatchersRepository;
  let transactions: TransactionsService;

  const text = (id: string, address: string, body: string, date = NOW): InboxSms => ({ id, address, body, date });

  beforeAll(async () => {
    await initDatabase();
    const user = await AppDataSource.getRepository(User).save({ name: 'Ada', email: 'ada@example.com', password: null });
    userId = user.id;
    const vaultRepo = AppDataSource.getRepository(Vault);
    cardVault = await vaultRepo.save({ userId, name: 'Card', description: '' });
    walletVault = await vaultRepo.save({ userId, name: 'Wallet', description: '' });
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  beforeEach(async () => {
    await AppDataSource.getRepository(VaultGmailWatcher).clear();
    await AppDataSource.getRepository(PendingGmailExpense).clear();
    await AppDataSource.getRepository(Expense).clear();

    inboxMessages = [];
    permitted = true;
    cursor = NOW - 60 * 60 * 1000;
    const inbox: SmsInbox = {
      isAvailable: () => true,
      hasPermission: async () => permitted,
      requestPermission: async () => permitted,
      read: async (sinceMs, address, limit) =>
        inboxMessages
          .filter((m) => m.date > sinceMs && (address === null || m.address.toLowerCase() === address.toLowerCase()))
          .sort((a, b) => b.date - a.date)
          .slice(0, limit),
    };
    const cursors: SmsCursorStore = { get: async () => cursor, set: async (_userId, value) => void (cursor = value) };

    watcherRepo = new VaultGmailWatchersRepository();
    const pendingRepo = new PendingGmailExpenseRepository();
    const tagsRepo = new TagsRepository();
    const templatesRepo = new EmailTemplatesRepository();
    transactions = new TransactionsService(new TransactionsRepository(), new VaultsRepository());

    sms = new SmsService(inbox, cursors, watcherRepo, pendingRepo, templatesRepo, tagsRepo, transactions, new GamificationService());
    watchers = new VaultWatchersService(watcherRepo, new VaultsRepository());
    templates = new EmailTemplatesService(templatesRepo, watcherRepo, tagsRepo);
    pending = new PendingGmailExpenseService(pendingRepo, tagsRepo, {} as GmailService, {} as AiService, transactions, templatesRepo, new PreferencesRepository());
  });

  const addListener = (vaultId: string, smsSender: string, bodyFilter?: string) => watchers.upsert(userId, vaultId, { source: 'sms', smsSender, gmailLabelId: 'ignored', subjectFilter: bodyFilter });

  it('only sets the baseline on the first sync', async () => {
    cursor = null;
    await addListener(cardVault.id, 'MYBANK');
    inboxMessages = [text('1', 'MYBANK', 'Tk 500 spent')];

    expect(await sms.sync(userId)).toEqual({ enqueued: 0, logged: 0 });
    expect(cursor).not.toBeNull();
    expect(await pending.list(userId)).toEqual([]);
  });

  it('does nothing without the SMS permission', async () => {
    permitted = false;
    await addListener(cardVault.id, 'MYBANK');
    inboxMessages = [text('1', 'MYBANK', 'Tk 500 spent')];
    const before = cursor;

    expect(await sms.sync(userId)).toEqual({ enqueued: 0, logged: 0 });
    expect(cursor).toBe(before);
  });

  it('routes SMS to vaults by sender and body filter, once per message, and serves the body for review', async () => {
    await addListener(walletVault.id, 'mybank');
    await addListener(cardVault.id, 'MYBANK', 'card ending');
    inboxMessages = [text('1', 'MyBank', 'Tk 500 spent on card ending 1234'), text('2', 'MYBANK', 'Tk 200 cash withdrawal'), text('3', 'OTHER', 'Tk 99 spent')];

    expect(await sms.sync(userId)).toEqual({ enqueued: 2, logged: 0 });
    expect(await sms.sync(userId)).toEqual({ enqueued: 0, logged: 0 });

    const items = await pending.list(userId);
    expect(items.map((item) => [item.gmailMessageId, item.vaultName, item.source])).toEqual(
      expect.arrayContaining([
        ['sms:1', 'Card', 'sms'],
        ['sms:2', 'Wallet', 'sms'],
      ]),
    );
    const card = items.find((item) => item.gmailMessageId === 'sms:1');
    expect(await pending.getEmail(userId, card?.id ?? '')).toEqual({ from: 'MyBank', subject: '', bodyText: 'Tk 500 spent on card ending 1234', emailDate: new Date(NOW).toISOString() });
  });

  it('logs a template match straight away with no queue item, and never twice', async () => {
    const listener = await addListener(cardVault.id, 'MYBANK');
    await templates.save(userId, listener.id ?? '', { name: 'Card spend', body: 'Tk {amount} spent at {merchant} on {date}.', dateFormat: 'DMY' });
    inboxMessages = [text('1', 'MYBANK', 'Tk 1,250.50 spent at Shwapno on 12/12/2026.')];

    expect(await sms.sync(userId)).toEqual({ enqueued: 0, logged: 1 });
    expect(await sms.sync(userId)).toEqual({ enqueued: 0, logged: 0 });

    const expenses = await AppDataSource.getRepository(Expense).find();
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({ title: 'Shwapno', amount: 1250.5, vaultId: cardVault.id });
    expect(await pending.list(userId)).toEqual([]);
    // Only the first sync logged, so the day was awarded once.
    expect(await AppDataSource.getRepository(AchievementAward).findBy({ userId, achievementId: 'daily_log' })).toEqual([expect.objectContaining({ xp: 10 })]);
  });

  it('tags an untagged template match like the latest tagged transaction with the same title', async () => {
    const grocery = await AppDataSource.getRepository(Tag).save({ userId, name: 'Grocery', icon: 'Tag' });
    await transactions.create(userId, { title: 'SHWAPNO', amount: 1, type: 'expense', date: '2026-11-01', tagIds: [grocery.id] });
    const listener = await addListener(cardVault.id, 'MYBANK');
    await templates.save(userId, listener.id ?? '', { name: 'Card spend', body: 'Tk {amount} spent at {merchant} on {date}.', dateFormat: 'DMY' });
    inboxMessages = [text('1', 'MYBANK', 'Tk 99 spent at Shwapno on 12/12/2026.')];

    expect(await sms.sync(userId)).toEqual({ enqueued: 0, logged: 1 });

    const logged = await AppDataSource.getRepository(Expense).findOneByOrFail({ title: 'Shwapno' });
    expect((await AppDataSource.getRepository(TransactionTag).findBy({ transactionId: logged.id })).map((link) => link.tagId)).toEqual([grocery.id]);
  });

  it('keeps SMS listeners out of the Gmail listener list, and requires a sender', async () => {
    await addListener(cardVault.id, 'MYBANK');
    await watchers.upsert(userId, walletVault.id, { gmailLabelId: 'Label_1' });

    expect((await watcherRepo.findManyForUser(userId)).map((w) => w.gmailLabelId)).toEqual(['Label_1']);
    expect((await watchers.listForUser(userId, 'sms')).map((w) => [w.smsSender, w.gmailLabelId])).toEqual([['MYBANK', '']]);
    await expect(addListener(cardVault.id, '  ')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('keeps an SMS listener an SMS listener when an edit leaves source and sender out', async () => {
    const listener = await addListener(cardVault.id, 'MYBANK', 'card');

    // What the flow's AI node sends: the listener's Gmail fields plus its own settings.
    const saved = await watchers.upsert(userId, cardVault.id, { gmailLabelId: '', subjectFilter: 'card', guidanceHint: 'Card spends only' }, listener.id);

    expect(saved).toMatchObject({ source: 'sms', smsSender: 'MYBANK', subjectFilter: 'card', guidanceHint: 'Card spends only' });
  });

  it('lists recent SMS from one sender for the template editor', async () => {
    inboxMessages = [text('1', 'MYBANK', 'old', NOW - 1000), text('2', 'OTHER', 'x'), text('3', 'mybank', 'new')];

    expect((await sms.listRecent('MYBANK')).map((m) => m.body)).toEqual(['new', 'old']);
  });
});
