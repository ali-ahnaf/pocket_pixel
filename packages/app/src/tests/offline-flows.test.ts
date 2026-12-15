import { AppDataSource } from '../db/data-source';
import { initDatabase } from '../db/init';
import { User } from '../entities/User.entity';
import { AppError } from '../errors/app-error';
import { runWizardTool } from '../lib/ai/wizard';
import { analyticsRepository } from '../repositories';
import { adventuresService, analyticsService, authService, debtsService, preferencesService, recurringService, tagsService, transactionsService, vaultsService } from '../services';

// ../services builds AiService, whose store imports expo-secure-store (a native module Jest cannot load).
jest.mock('../lib/ai/credential-store', () => ({ aiCredentialStore: {} }));
// MonthlyRecapService's default notifier loads expo-notifications.
jest.mock('../lib/notifications/recap-notifier', () => ({ recapNotifier: {} }));
// DebtsService's default notifier loads expo-notifications too; these flows only need it to resolve.
jest.mock('../lib/notifications/debt-notifier', () => ({ debtNotifier: { schedule: async () => undefined, cancel: async () => undefined } }));
// Same for AuthService's session store. An in-memory stand-in lets restoreSession run for real.
jest.mock('../lib/auth/session-store', () => {
  let stored: string | null = null;
  return { sessionStore: { get: async () => stored, set: async (id: string) => void (stored = id), clear: async () => void (stored = null) } };
});
// GmailService's defaults load the IMAP socket client and expo-secure-store; these flows never connect Gmail.
jest.mock('../lib/imap/client', () => ({ openImapSession: jest.fn() }));
jest.mock('../lib/gmail/connection-store', () => ({ gmailConnectionStore: {} }));
jest.mock('../lib/sms/inbox', () => ({ smsInbox: {}, smsCursorStore: {} }));

const today = new Date().toISOString().slice(0, 10);
const [year, month] = today.split('-').map(Number);
const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// Real SQL: the moduleNameMapper in jest.config.js points the data source at an in-memory SQLite DB.
describe('offline flows', () => {
  let userId: string;

  beforeAll(async () => {
    await initDatabase();
    userId = await authService.signUp({ name: 'Ada', email: 'ada@example.com', password: 's3cret-pass' });
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it('creates the user and Main Stash on sign-up, and nothing more on sign-in', async () => {
    const yearly = await analyticsService.yearly(userId);
    expect(yearly.reduce((sum, r) => sum + Number(r.count), 0)).toBe(0);

    const vaults = await vaultsService.list(userId);
    expect(vaults).toHaveLength(1);
    expect(vaults[0]).toMatchObject({ name: 'Main Stash', isDefault: true });

    expect(await authService.signIn({ email: ' ADA@example.com ', password: 's3cret-pass' })).toBe(userId);
    expect(await AppDataSource.getRepository(User).count()).toBe(1);
    expect(await vaultsService.list(userId)).toHaveLength(1);
  });

  it('rejects a duplicate sign-up and a wrong password, and restores the session of a signed-in user', async () => {
    await expect(authService.signUp({ name: 'Other', email: 'ada@example.com', password: 'another-pass' })).rejects.toMatchObject({ constructor: AppError, statusCode: 409 });
    await expect(authService.signIn({ email: 'ada@example.com', password: 'wrong' })).rejects.toMatchObject({ constructor: AppError, statusCode: 401 });

    expect(await authService.restoreSession()).toBe(userId);
    await authService.signOut();
    expect(await authService.restoreSession()).toBeNull();
    await authService.signIn({ email: 'ada@example.com', password: 's3cret-pass' });
  });

  it('runs a migration that matches the entities exactly', async () => {
    const diff = await AppDataSource.driver.createSchemaBuilder().log();
    expect(diff.upQueries.map((q) => q.query)).toEqual([]);
  });

  it('creates a transaction with a tag and lists it for its month', async () => {
    const tag = await tagsService.create(userId, { name: 'Food' });
    const created = await transactionsService.create(userId, { amount: 12.5, type: 'expense', title: 'Lunch', tagIds: [tag.id], date: today });

    const listed = await transactionsService.list(userId, { month, year });
    expect(listed).toEqual([expect.objectContaining({ id: created.id, amount: 12.5, type: 'expense', date: today, tags: [expect.objectContaining({ id: tag.id, name: 'Food' })] })]);
  });

  it('counts all-time live transactions per tag', async () => {
    const food = await tagsService.create(userId, { name: 'Food' });
    const unused = await tagsService.create(userId, { name: 'Unused' });
    const first = await transactionsService.create(userId, { amount: 5, type: 'expense', title: 'A', tagIds: [food.id], date: today });
    const second = await transactionsService.create(userId, { amount: 6, type: 'expense', title: 'B', tagIds: [food.id], date: addDays(today, -400) });
    expect((await tagsService.transactionCounts(userId))[food.id]).toBe(2);

    await transactionsService.remove(userId, first.id);
    const counts = await tagsService.transactionCounts(userId);
    expect(counts[food.id]).toBe(1);
    expect(counts[unused.id]).toBeUndefined();

    // The DB is shared across tests; remove the old-dated row so later analytics assertions are unaffected.
    await transactionsService.remove(userId, second.id);
  });

  it('computes the all-time net balance per vault', async () => {
    const vault = await vaultsService.create(userId, { name: 'Balance Check' });
    const income = await transactionsService.create(userId, { amount: 100, type: 'income', title: 'Pay', tagIds: [], vaultId: vault.id, date: today });
    const expense = await transactionsService.create(userId, { amount: 30.5, type: 'expense', title: 'Food', tagIds: [], vaultId: vault.id, date: today });
    const deleted = await transactionsService.create(userId, { amount: 9, type: 'expense', title: 'Oops', tagIds: [], vaultId: vault.id, date: today });
    await transactionsService.remove(userId, deleted.id);

    expect((await vaultsService.netBalances(userId))[vault.id]).toBe(69.5);

    // The DB is shared across tests; remove the rows so later analytics assertions are unaffected.
    await transactionsService.remove(userId, income.id);
    await transactionsService.remove(userId, expense.id);
    expect((await vaultsService.netBalances(userId))[vault.id]).toBeUndefined();
  });

  it('creates two rows for a transfer between two vaults and rejects a same-vault transfer', async () => {
    const [main] = await vaultsService.list(userId);
    const savings = await vaultsService.create(userId, { name: 'Savings' });
    const before = await transactionsService.list(userId, { month, year });

    await transactionsService.createTransferTransaction(userId, { amount: 40, vaultId: main.id, targetVaultId: savings.id, date: today });

    const after = await transactionsService.list(userId, { month, year });
    const added = after.filter((tx) => !before.some((b) => b.id === tx.id));
    expect(added.map((tx) => [tx.type, tx.vaultId, tx.amount, tx.isTransfer]).sort()).toEqual([
      ['expense', main.id, 40, true],
      ['income', savings.id, 40, true],
    ]);
    await expect(transactionsService.createTransferTransaction(userId, { amount: 1, vaultId: main.id, targetVaultId: main.id })).rejects.toMatchObject({ constructor: AppError, statusCode: 400 });
  });

  it('creates, updates and removes a tag, and the cached list follows', async () => {
    const tag = await tagsService.create(userId, { name: 'Rent' });
    expect((await tagsService.listCached(userId)).map((t) => t.name)).toContain('Rent');

    await tagsService.update(userId, tag.id, { name: 'Housing' });
    expect((await tagsService.listCached(userId)).map((t) => t.name)).toEqual(expect.arrayContaining(['Housing']));
    expect((await tagsService.listCached(userId)).map((t) => t.name)).not.toContain('Rent');

    await tagsService.remove(userId, tag.id);
    expect((await tagsService.listCached(userId)).map((t) => t.id)).not.toContain(tag.id);
  });

  it('lists recently used tags newest first, skipping unused tags and deleted transactions', async () => {
    const otherUserId = await authService.signUp({ name: 'Grace', email: 'grace@example.com', password: 's3cret-pass' });
    const [older, newer, unused, onDeleted] = await Promise.all(['Older', 'Newer', 'Unused', 'OnDeleted'].map((name) => tagsService.create(otherUserId, { name })));
    await transactionsService.create(otherUserId, { amount: 1, type: 'expense', title: 'A', tagIds: [older.id], date: today });
    await transactionsService.create(otherUserId, { amount: 2, type: 'expense', title: 'B', tagIds: [newer.id], date: today });
    const deleted = await transactionsService.create(otherUserId, { amount: 3, type: 'expense', title: 'C', tagIds: [onDeleted.id], date: today });
    await transactionsService.remove(otherUserId, deleted.id);
    // createdAt has one-second resolution, so set it explicitly to make the order deterministic.
    await AppDataSource.query(`UPDATE transaction_tags SET createdAt = datetime('now', '+1 minute') WHERE tagId = ?`, [newer.id]);

    const recent = await tagsService.listRecent(otherUserId);
    expect(recent.map((t) => t.name)).toEqual(['Newer', 'Older']);
    expect(recent.map((t) => t.id)).not.toContain(unused.id);
    expect(await tagsService.listRecent(otherUserId, 1)).toHaveLength(1);
  });

  it('applies a debt into a transaction, or settles it without one', async () => {
    const [main] = await vaultsService.list(userId);
    const debt = await debtsService.create(userId, { title: 'Owe Sam', amount: 25, type: 'expense' });
    const applied = await debtsService.apply(userId, debt.id, { vaultId: main.id });

    const listed = await transactionsService.list(userId, { month, year });
    expect(listed).toEqual(expect.arrayContaining([expect.objectContaining({ id: applied.id, title: 'Owe Sam', amount: 25, vaultId: main.id })]));
    expect(await debtsService.list(userId, 'completed')).toEqual(expect.arrayContaining([expect.objectContaining({ id: debt.id, completed: true })]));

    const skipped = await debtsService.create(userId, { title: 'Lent Kim', amount: 10, type: 'income' });
    const countBefore = listed.length;
    await debtsService.apply(userId, skipped.id, { skipTransaction: true });
    expect(await transactionsService.list(userId, { month, year })).toHaveLength(countBefore);
  });

  it('creates preferences on first read and updates them', async () => {
    expect(await preferencesService.getOrCreate(userId)).toMatchObject({ userId, showIncome: false, showExpense: false });
    await preferencesService.update(userId, { showIncome: true });
    expect(await preferencesService.getOrCreate(userId)).toMatchObject({ showIncome: true, showExpense: false });
  });

  it('answers the wizard tools with aggregated rows scoped to the user', async () => {
    const wizUserId = await authService.signUp({ name: 'Wiz', email: 'wiz@example.com', password: 's3cret-pass' });
    const [main] = await vaultsService.list(wizUserId);
    const fun = await vaultsService.create(wizUserId, { name: 'Fun', monthlyBudget: 50 });
    const food = await tagsService.create(wizUserId, { name: 'Food' });
    const bills = await tagsService.create(wizUserId, { name: 'Bills' });
    await transactionsService.create(wizUserId, { amount: 20, type: 'expense', title: 'Lunch', tagIds: [food.id], vaultId: main.id, date: today });
    await transactionsService.create(wizUserId, { amount: 30, type: 'expense', title: 'Groceries', tagIds: [food.id, bills.id], vaultId: fun.id, date: today });
    await transactionsService.create(wizUserId, { amount: 100, type: 'income', title: 'Gift', tagIds: [], vaultId: main.id, date: today });
    await transactionsService.create(wizUserId, { amount: 999, type: 'expense', title: 'Old', tagIds: [food.id], vaultId: main.id, date: '2000-01-15' });

    const range = { from: `${today.slice(0, 7)}-01`, to: today };
    const tool = async (name: string, args: object): Promise<unknown> => JSON.parse(await runWizardTool(analyticsRepository, wizUserId, name, JSON.stringify(args)));

    expect(await tool('spending_by_tag', range)).toEqual([
      { tag: 'Food', total: 50, count: 2 },
      { tag: 'Bills', total: 30, count: 1 },
    ]);
    expect(await tool('totals_by_month', range)).toEqual([{ month: today.slice(0, 7), expense: 50, income: 100, count: 3 }]);
    expect(await tool('vault_budgets', range)).toEqual([
      { vault: 'Fun', monthlyBudget: 50, spent: 30 },
      { vault: 'Main Stash', monthlyBudget: null, spent: 20 },
    ]);
    const found = (await tool('find_transactions', { ...range, tag: 'food' })) as { title: string; tags: string }[];
    expect(found.map((row) => row.title)).toEqual(['Groceries', 'Lunch']);
    expect(found[0].tags.split(', ').sort()).toEqual(['Bills', 'Food']);
    expect(await tool('find_transactions', { from: '2000-01-01', to: '2000-12-31', search: 'ol', limit: 99 })).toEqual([
      { date: '2000-01-15', title: 'Old', amount: 999, type: 'expense', vault: 'Main Stash', tags: 'Food' },
    ]);
    const later = await debtsService.create(wizUserId, { title: 'Owe Sam', amount: 25, type: 'expense' });
    await debtsService.create(wizUserId, { title: 'Lent Kim', amount: 40, type: 'income', dueDate: '2030-01-01' });
    await debtsService.remove(wizUserId, (await debtsService.create(wizUserId, { title: 'Settled', amount: 5, type: 'expense' })).id);
    expect(await tool('open_debts', {})).toEqual([
      { title: 'Lent Kim', amount: 40, type: 'income', dueDate: '2030-01-01' },
      { title: later.title, amount: 25, type: 'expense', dueDate: null },
    ]);
    expect(await tool('vault_balances', {})).toEqual([
      { vault: 'Fun', description: expect.any(String), isDefault: 0, monthlyBudget: 50, income: 0, expense: 30, balance: -30 },
      { vault: 'Main Stash', description: expect.any(String), isDefault: 1, monthlyBudget: null, income: 100, expense: 1019, balance: -919 },
    ]);
    await recurringService.create(wizUserId, { title: 'Netflix', amount: 15, type: 'expense', interval: 'monthly', startDate: '2099-01-01', tagIds: [bills.id], vaultId: fun.id });
    expect(await tool('recurring_transactions', {})).toEqual([
      { title: 'Netflix', amount: 15, type: 'expense', interval: 'monthly', startDate: '2099-01-01', endDate: '2099-12-31', vault: 'Fun', tags: 'Bills' },
    ]);
    const trip = await adventuresService.create(wizUserId, { name: 'Japan', fund: 2000 });
    await adventuresService.addItem(wizUserId, trip.id, { name: 'Flights', plannedCost: 800 });
    await adventuresService.create(wizUserId, { name: 'Camping' });
    expect(await tool('adventures', {})).toEqual([
      { adventure: 'Camping', fund: null, startDate: null, endDate: null, completedAt: null, item: null, plannedCost: null, actualCost: null, isBought: null },
      { adventure: 'Japan', fund: 2000, startDate: null, endDate: null, completedAt: null, item: 'Flights', plannedCost: 800, actualCost: null, isBought: 0 },
    ]);
    expect(await tool('drop_tables', {})).toEqual({ error: 'Unknown tool drop_tables.' });
    expect(JSON.parse(await runWizardTool(analyticsRepository, wizUserId, 'totals_by_month', 'not json'))).toEqual({ error: 'Arguments were not valid JSON.' });
  });

  it('lets the wizard add transactions and adventure items by name, refusing unknown names', async () => {
    const wizUserId = await authService.signUp({ name: 'Scribe', email: 'scribe@example.com', password: 's3cret-pass' });
    const [main] = await vaultsService.list(wizUserId);
    const fun = await vaultsService.create(wizUserId, { name: 'Fun' });
    await tagsService.create(wizUserId, { name: 'Food' });
    const actions = { tags: tagsService, vaults: vaultsService, transactions: transactionsService, adventures: adventuresService };
    const tool = async (name: string, args: object, withActions = true): Promise<unknown> =>
      JSON.parse(await runWizardTool(analyticsRepository, wizUserId, name, JSON.stringify(args), withActions ? actions : undefined));

    expect(await tool('add_transaction', { title: 'Coffee', amount: 5, type: 'expense', tags: ['food'] })).toEqual({
      added: { title: 'Coffee', amount: 5, type: 'expense', date: expect.any(String), vault: main.name, tags: ['Food'] },
    });
    await tool('add_transaction', { title: 'Salary', amount: 900, type: 'income', vault: 'fun', date: '2001-02-03' });
    expect(await tool('add_transaction', { title: 'X', amount: 1, type: 'expense', vault: 'Nope' })).toEqual({ error: expect.stringContaining('No vault named Nope') });
    expect(await tool('add_transaction', { title: 'X', amount: 1, type: 'expense', tags: ['Nope'] })).toEqual({ error: expect.stringContaining('Unknown tags: Nope') });
    expect(await tool('add_transaction', { title: 'X', amount: -1, type: 'expense' })).toEqual({ error: expect.any(String) });
    expect(await tool('add_transaction', { title: 'X', amount: 1, type: 'expense' }, false)).toEqual({ error: 'Unknown tool add_transaction.' });
    const added = await transactionsService.list(wizUserId, { period: 'all' });
    expect(added.map((tx) => [tx.title, tx.amount, tx.vaultId, tx.tags.map((tag) => tag.name)]).sort()).toEqual([
      ['Coffee', 5, main.id, ['Food']],
      ['Salary', 900, fun.id, []],
    ]);
    expect(added.find((tx) => tx.title === 'Salary')?.date).toBe('2001-02-03');

    const trip = await adventuresService.create(wizUserId, { name: 'Japan' });
    expect(await tool('add_adventure_item', { adventure: 'japan', name: 'Rail pass', planned_cost: 300 })).toEqual({ added: { adventure: 'Japan', name: 'Rail pass', plannedCost: 300 } });
    expect((await adventuresService.listItems(wizUserId, trip.id)).map((item) => [item.name, item.plannedCost])).toEqual([['Rail pass', 300]]);
    expect(await tool('add_adventure_item', { adventure: 'Mars', name: 'Rocket', planned_cost: 1 })).toEqual({ error: expect.stringContaining('No adventure named Mars') });
    await adventuresService.complete(wizUserId, trip.id);
    expect(await tool('add_adventure_item', { adventure: 'Japan', name: 'Sushi', planned_cost: 50 })).toEqual({ error: expect.stringContaining('is complete') });
  });

  it('keeps recurring templates out of monthly and yearly analytics, and groups tag analytics by tag', async () => {
    const travel = await tagsService.create(userId, { name: 'Travel' });
    await transactionsService.create(userId, { amount: 30, type: 'expense', title: 'Train', tagIds: [travel.id], date: today });
    // A template far in the future: it has no date, and catch-up never reaches it.
    await recurringService.create(userId, { title: 'Insurance', amount: 999, type: 'expense', interval: 'yearly', startDate: '2099-01-01', tagIds: [travel.id] });

    const real = await transactionsService.list(userId, { period: 'all' });
    const expected = (['expense', 'income'] as const)
      .map((type) => {
        const rows = real.filter((tx) => tx.type === type);
        return { type, total: rows.reduce((sum, tx) => sum + tx.amount, 0), count: rows.length };
      })
      .filter((r) => r.count > 0);
    const shape = (rows: { type: string; total: string; count: string }[]) =>
      rows.map((r) => ({ type: r.type, total: Number(r.total), count: Number(r.count) })).sort((a, b) => a.type.localeCompare(b.type));

    const yearly = await analyticsService.yearly(userId);
    expect(yearly.map((r) => r.year)).toEqual(expected.map(() => String(year)));
    expect(shape(yearly)).toEqual(expected);

    const monthly = await analyticsService.monthly(userId, year);
    expect(monthly.map((r) => r.month)).toEqual(expected.map(() => String(month).padStart(2, '0')));
    expect(shape(monthly)).toEqual(expected);

    const expectedTags = new Map<string, { tagId: string; tag: string; type: string; total: number; count: number }>();
    for (const tx of real) {
      for (const tag of tx.tags) {
        const row = expectedTags.get(`${tag.id}:${tx.type}`) ?? { tagId: tag.id, tag: tag.name, type: tx.type, total: 0, count: 0 };
        expectedTags.set(`${tag.id}:${tx.type}`, { ...row, total: row.total + tx.amount, count: row.count + 1 });
      }
    }
    const byKey = (a: { tagId: string; type: string }, b: { tagId: string; type: string }) => `${a.tagId}:${a.type}`.localeCompare(`${b.tagId}:${b.type}`);
    const tags = await analyticsService.tags(userId, year);
    expect(tags.map((r) => Object.keys(r).sort())).toEqual(tags.map(() => ['count', 'tag', 'tagId', 'total', 'type']));
    expect(tags.map((r) => ({ tagId: r.tagId, tag: r.tag, type: r.type, total: Number(r.total), count: Number(r.count) })).sort(byKey)).toEqual([...expectedTags.values()].sort(byKey));
    expect(tags).toEqual(expect.arrayContaining([expect.objectContaining({ tagId: travel.id, tag: 'Travel', type: 'expense' })]));
  });

  it('scopes yearly, monthly and tag analytics to the given vaults', async () => {
    const vaultUserId = await authService.signUp({ name: 'Vee', email: 'vee@example.com', password: 's3cret-pass' });
    const [main] = await vaultsService.list(vaultUserId);
    const side = await vaultsService.create(vaultUserId, { name: 'Side' });
    const food = await tagsService.create(vaultUserId, { name: 'Food' });
    await transactionsService.create(vaultUserId, { amount: 10, type: 'expense', tagIds: [food.id], vaultId: main.id, date: today });
    await transactionsService.create(vaultUserId, { amount: 25, type: 'expense', tagIds: [food.id], vaultId: side.id, date: today });

    const totalOf = (rows: { total: string }[]): number => rows.reduce((sum, r) => sum + Number(r.total), 0);
    expect(totalOf(await analyticsService.yearly(vaultUserId))).toBe(35);
    expect(totalOf(await analyticsService.yearly(vaultUserId, [side.id]))).toBe(25);
    expect(totalOf(await analyticsService.yearly(vaultUserId, [main.id, side.id]))).toBe(35);
    expect(totalOf(await analyticsService.monthly(vaultUserId, year, [side.id]))).toBe(25);
    expect(totalOf(await analyticsService.tags(vaultUserId, year, [main.id]))).toBe(10);
  });

  it('aggregates all-time stats per month, vault and tag, and lists the largest expenses', async () => {
    const statsUserId = await authService.signUp({ name: 'Stat', email: 'stat@example.com', password: 's3cret-pass' });
    const [main] = await vaultsService.list(statsUserId);
    const side = await vaultsService.create(statsUserId, { name: 'Side' });
    const food = await tagsService.create(statsUserId, { name: 'Food' });
    await transactionsService.create(statsUserId, { amount: 100, type: 'income', vaultId: main.id, date: '2025-11-01' });
    await transactionsService.create(statsUserId, { amount: 9, type: 'expense', tagIds: [food.id], vaultId: main.id, date: '2025-11-05' });
    await transactionsService.create(statsUserId, { amount: 30, type: 'expense', tagIds: [food.id], vaultId: side.id, date: '2026-01-10' });
    await transactionsService.create(statsUserId, { amount: 4, type: 'expense', title: 'No vault', date: '2026-01-11' });
    await recurringService.create(statsUserId, { title: 'Template', amount: 999, type: 'expense', interval: 'yearly', startDate: addDays(today, 30) });
    const deleted = await transactionsService.create(statsUserId, { amount: 500, type: 'expense', tagIds: [food.id], vaultId: main.id, date: '2025-12-01' });
    await transactionsService.remove(statsUserId, deleted.id);

    const rows = await analyticsService.monthlyByVault(statsUserId);
    expect(rows).toHaveLength(4);
    expect(rows).toEqual(
      expect.arrayContaining([
        { month: '2025-11', vaultId: main.id, type: 'income', total: 100 },
        { month: '2025-11', vaultId: main.id, type: 'expense', total: 9 },
        { month: '2026-01', vaultId: side.id, type: 'expense', total: 30 },
        { month: '2026-01', vaultId: null, type: 'expense', total: 4 },
      ]),
    );
    expect(await analyticsService.monthlyByVault(statsUserId, [side.id])).toEqual([{ month: '2026-01', vaultId: side.id, type: 'expense', total: 30 }]);

    expect(await analyticsService.tagExpenses(statsUserId)).toEqual([
      { tag: 'Food', total: 39 },
      { tag: null, total: 4 },
    ]);
    expect(await analyticsService.tagExpenses(statsUserId, [main.id])).toEqual([{ tag: 'Food', total: 9 }]);

    const top = await transactionsService.list(statsUserId, { period: 'all', type: 'expense', top: 2 });
    expect(top.map((tx) => tx.amount)).toEqual([30, 9]);
    expect(top[0].tags.map((t) => t.name)).toEqual(['Food']);
    const topMain = await transactionsService.list(statsUserId, { period: 'all', type: 'expense', vaultIds: [main.id], top: 5 });
    expect(topMain.map((tx) => tx.amount)).toEqual([9]);
  });

  describe('Recurring', () => {
    it('catches up missed occurrences once, honouring skips, and never recreates a deleted one', async () => {
      const quest = (await recurringService.create(userId, { title: 'Gym', amount: 5, type: 'expense', interval: 'daily', startDate: today }))!;
      expect((await recurringService.occurrences(userId, year, month)).map((o) => o.date)).toContain(today);

      await recurringService.skip(userId, quest.id, addDays(today, 1));
      expect(await recurringService.catchUp(userId, addDays(today, 3))).toBe(3);
      expect(await recurringService.catchUp(userId, addDays(today, 3))).toBe(0);

      const generated = (await transactionsService.list(userId, { period: 'all' })).filter((tx) => tx.title === 'Gym');
      expect(generated.map((tx) => tx.date).sort()).toEqual([today, addDays(today, 2), addDays(today, 3)]);
      await expect(recurringService.apply(userId, quest.id, today)).rejects.toMatchObject({ constructor: AppError, statusCode: 409 });

      const deletedDate = addDays(today, 2);
      await transactionsService.remove(userId, generated.find((tx) => tx.date === deletedDate)!.id);
      expect(await recurringService.catchUp(userId, addDays(today, 3))).toBe(0);
      const [y, m] = deletedDate.split('-').map(Number);
      expect((await recurringService.occurrences(userId, y, m)).map((o) => o.date)).not.toContain(deletedDate);
    });

    // AuthProvider runs this catch-up for the restored user on launch and on every foreground.
    it('catches up for the restored session user when the app reopens', async () => {
      await recurringService.create(userId, { title: 'Coffee', amount: 3, type: 'expense', interval: 'daily', startDate: today });

      await authService.signIn({ email: 'ada@example.com', password: 's3cret-pass' });
      const restored = (await authService.restoreSession())!;
      await recurringService.catchUp(restored);
      await recurringService.catchUp(restored);

      const coffee = (await transactionsService.list(userId, { period: 'all' })).filter((tx) => tx.title === 'Coffee');
      expect(coffee.map((tx) => tx.date)).toEqual([today]);
    });
  });
});
