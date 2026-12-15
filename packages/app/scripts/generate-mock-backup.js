#!/usr/bin/env node
// Builds a SQLite backup with a year of realistic data, for testing and demos.
//
//   node scripts/generate-mock-backup.js [outFile] [email]
//
// Defaults: ./mock-backup.sqlite and demo@example.com. In the app, sign in with the same email and use
// Settings > Restore (the restore matches the backup user by email and re-owns the rows).
// The schema comes from the app's real migrations, so it stays in step with the app.
// Output is deterministic for a given date. Not covered: Gmail watchers, email templates, pending Gmail expenses, SMS listeners.

const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const Database = require('better-sqlite3');
require('reflect-metadata');
const { DataSource } = require('typeorm');

const out = path.resolve(process.argv[2] ?? 'mock-backup.sqlite');
const email = (process.argv[3] ?? 'demo@example.com').toLowerCase();

// Load the app's TypeScript migrations without a build step.
require.extensions['.ts'] = (module, file) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  module._compile(outputText, file);
};
const migrationDir = path.join(__dirname, '../src/migrations');
const migrations = fs
  .readdirSync(migrationDir)
  .sort()
  .flatMap((f) => Object.values(require(path.join(migrationDir, f))));

// ---------- helpers ----------
let seed = 20261215;
const rand = () => ((seed = (seed + 0x6d2b79f5) | 0), ((t) => ((t = Math.imul(t ^ (t >>> 15), t | 1)), (t ^= t + Math.imul(t ^ (t >>> 7), t | 61)), ((t ^ (t >>> 14)) >>> 0) / 4294967296))(seed));
const between = (min, max) => min + rand() * (max - min);
const pick = (list) => list[Math.floor(rand() * list.length)];
const money = (n) => Math.round(n * 100) / 100;
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => (c === 'x' ? (rand() * 16) | 0 : ((rand() * 4) | 0) + 8).toString(16));
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const stamp = (date) => `${date} ${String(8 + Math.floor(rand() * 13)).padStart(2, '0')}:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00`;

const today = new Date(`${iso(new Date())}T00:00:00Z`);
const start = addDays(today, -364);
const todayIso = iso(today);
const startIso = iso(start);

// ---------- build rows ----------
const userId = uuid();
const vaults = [
  { name: 'Main Stash', icon: 'Wallet', color: '#3b82f6', budget: 2200, isDefault: 1 },
  { name: 'Savings', icon: 'PiggyBank', color: '#22c55e', budget: null },
  { name: 'Credit Card', icon: 'CreditCard', color: '#ef4444', budget: 700 },
  { name: 'Cash', icon: 'Banknote', color: '#f59e0b', budget: 250 },
  { name: 'Travel Fund', icon: 'Plane', color: '#06b6d4', budget: null },
].map((v) => ({ ...v, id: uuid() }));
const vault = Object.fromEntries(vaults.map((v) => [v.name, v.id]));

const tags = [
  ['Groceries', 'ShoppingCart', '#22c55e'],
  ['Dining', 'Utensils', '#f97316'],
  ['Coffee', 'Coffee', '#a16207'],
  ['Transport', 'Bus', '#0ea5e9'],
  ['Rent', 'Home', '#6366f1'],
  ['Utilities', 'Zap', '#f59e0b'],
  ['Subscriptions', 'Tv', '#8b5cf6'],
  ['Health', 'HeartPulse', '#ef4444'],
  ['Fitness', 'Dumbbell', '#10b981'],
  ['Entertainment', 'Film', '#d946ef'],
  ['Shopping', 'ShoppingBag', '#ec4899'],
  ['Education', 'GraduationCap', '#3b82f6'],
  ['Gifts', 'Gift', '#f43f5e'],
  ['Travel', 'Plane', '#06b6d4'],
  ['Pets', 'PawPrint', '#84cc16'],
  ['Salary', 'Briefcase', '#22c55e'],
  ['Freelance', 'Laptop', '#0ea5e9'],
].map(([name, icon, color]) => ({ id: uuid(), name, icon, color }));
const tag = Object.fromEntries(tags.map((t) => [t.name, t.id]));

const expenses = []; // { id, title, amount, type, date, interval, startDate, endDate, vaultId, sourceRecurringId, isTransfer, tagIds }
const skips = [];
const add = (row) => expenses.push({ id: uuid(), interval: null, startDate: null, endDate: null, sourceRecurringId: null, isTransfer: 0, tagIds: [], ...row, amount: money(row.amount) });
const inRange = (date) => date >= startIso && date <= todayIso;

// Opening balances so vaults start positive.
add({ title: 'Opening balance', amount: 3500, type: 'income', date: startIso, vaultId: vault['Main Stash'] });
add({ title: 'Opening balance', amount: 8000, type: 'income', date: startIso, vaultId: vault['Savings'] });

// Recurring templates, with every past occurrence applied (a couple skipped), like the app's catch-up does.
const endIso = iso(addDays(new Date(Date.UTC(start.getUTCFullYear() + 2, start.getUTCMonth(), start.getUTCDate())), -1));
const recurring = [
  { title: 'Rent', amount: 1250, type: 'expense', interval: 'monthly', day: 1, vault: 'Main Stash', tags: ['Rent'] },
  { title: 'Salary', amount: 3500, type: 'income', interval: 'monthly', day: 25, vault: 'Main Stash', tags: ['Salary'] },
  { title: 'Internet', amount: 49.9, type: 'expense', interval: 'monthly', day: 8, vault: 'Main Stash', tags: ['Utilities'] },
  { title: 'Phone plan', amount: 24, type: 'expense', interval: 'monthly', day: 12, vault: 'Credit Card', tags: ['Utilities'] },
  { title: 'Netflix', amount: 15.49, type: 'expense', interval: 'monthly', day: 14, vault: 'Credit Card', tags: ['Subscriptions', 'Entertainment'] },
  { title: 'Spotify', amount: 10.99, type: 'expense', interval: 'monthly', day: 3, vault: 'Credit Card', tags: ['Subscriptions'] },
  { title: 'Gym membership', amount: 35, type: 'expense', interval: 'monthly', day: 5, vault: 'Credit Card', tags: ['Fitness', 'Health'] },
  { title: 'Cat food delivery', amount: 28, type: 'expense', interval: 'weekly', day: 0, vault: 'Credit Card', tags: ['Pets'] },
];
const skipped = new Set(['Gym membership', 'Netflix']);
for (const r of recurring) {
  const first = r.interval === 'weekly' ? start : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + (start.getUTCDate() > r.day ? 1 : 0), r.day));
  const template = uuid();
  add({
    id: template,
    title: r.title,
    amount: r.amount,
    type: r.type,
    date: null,
    interval: r.interval,
    startDate: iso(first),
    endDate: endIso,
    vaultId: vault[r.vault],
    tagIds: r.tags.map((t) => tag[t]),
  });
  let n = 0;
  for (let d = first; iso(d) <= todayIso; d = r.interval === 'weekly' ? addDays(d, 7) : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, r.day))) {
    // Skip one past occurrence for the first two subscriptions to exercise skip records.
    if (skipped.has(r.title) && ++n === 4) {
      skips.push({ recurringId: template, date: iso(d) });
      continue;
    }
    add({ title: r.title, amount: r.amount, type: r.type, date: iso(d), vaultId: vault[r.vault], sourceRecurringId: template, tagIds: r.tags.map((t) => tag[t]) });
  }
}

// Day-to-day spending: [title pool, tag, vault, min, max, chance per day]. Dec and summer get extra weight below.
const spending = [
  [['Weekly groceries', 'Supermarket run', 'Farmers market', 'Corner shop'], 'Groceries', 'Main Stash', 18, 95, 0.4],
  [['Lunch out', 'Pizza night', 'Sushi', 'Burger place', 'Date night dinner', 'Takeaway'], 'Dining', 'Credit Card', 9, 62, 0.3],
  [['Flat white', 'Latte', 'Cold brew'], 'Coffee', 'Cash', 3.2, 6.5, 0.4],
  [['Metro card top-up', 'Taxi', 'Ride share', 'Bus ticket', 'Fuel'], 'Transport', 'Main Stash', 3, 38, 0.3],
  [['Pharmacy', 'Vitamins', 'Dentist', 'Doctor visit'], 'Health', 'Main Stash', 8, 120, 0.05],
  [['Cinema', 'Concert ticket', 'Game purchase', 'Bowling', 'Museum'], 'Entertainment', 'Credit Card', 8, 70, 0.08],
  [['New sneakers', 'Jacket', 'Headphones', 'Home decor', 'Online order', 'Books'], 'Shopping', 'Credit Card', 15, 180, 0.08],
  [['Online course', 'Udemy bundle', 'Textbook'], 'Education', 'Credit Card', 12, 90, 0.015],
  [['Vet check-up', 'Pet toys', 'Cat litter'], 'Pets', 'Credit Card', 10, 70, 0.03],
];
for (let d = start; iso(d) <= todayIso; d = addDays(d, 1)) {
  const date = iso(d);
  const month = d.getUTCMonth();
  for (const [titles, t, v, min, max, chance] of spending) {
    const boost = (t === 'Shopping' || t === 'Dining') && month === 11 ? 1.6 : 1;
    if (rand() > chance * boost) continue;
    const second = rand() < 0.08 && t !== 'Coffee' ? pick(['Entertainment', 'Health', 'Gifts']) : null;
    add({ title: pick(titles), amount: between(min, max), type: 'expense', date, vaultId: vault[v], tagIds: [tag[t], ...(second ? [tag[second]] : [])] });
  }
  // Utilities: electricity and water every other month, around the 18th.
  if (d.getUTCDate() === 18 && month % 2 === 0) {
    add({ title: 'Electricity bill', amount: between(55, 110), type: 'expense', date, vaultId: vault['Main Stash'], tagIds: [tag['Utilities']] });
    add({ title: 'Water bill', amount: between(25, 45), type: 'expense', date, vaultId: vault['Main Stash'], tagIds: [tag['Utilities']] });
  }
}

// Freelance income (about every 6 weeks) and a few gifts and one-offs.
for (let d = addDays(start, 20); iso(d) <= todayIso; d = addDays(d, Math.round(between(35, 50)))) {
  add({
    title: pick(['Freelance: landing page', 'Freelance: app audit', 'Freelance: API work', 'Consulting hours']),
    amount: between(350, 1100),
    type: 'income',
    date: iso(d),
    vaultId: vault['Main Stash'],
    tagIds: [tag['Freelance']],
  });
}
const oneOffs = [
  [-310, 'Birthday gift for Sam', 'Gifts', 'Credit Card', 'expense', 64],
  [-200, 'Tax refund', 'Salary', 'Main Stash', 'income', 640],
  [-150, 'Wedding gift', 'Gifts', 'Credit Card', 'expense', 150],
  [-95, 'Year-end bonus', 'Salary', 'Main Stash', 'income', 900],
  [-60, 'Laptop repair', 'Shopping', 'Credit Card', 'expense', 210],
  [-12, 'Holiday gifts', 'Gifts', 'Credit Card', 'expense', 240],
];
for (const [offset, title, t, v, type, amount] of oneOffs) {
  const date = iso(addDays(today, offset));
  if (inRange(date)) add({ title, amount, type, date, vaultId: vault[v], tagIds: [tag[t]] });
}

// Summer trip paid from the Travel Fund.
const trip = iso(addDays(today, -165));
for (const [i, [title, amount]] of [
  ['Flights', 520],
  ['Hotel, 5 nights', 610],
  ['Airport transfer', 42],
  ['Street food tour', 68],
  ['Day trip tickets', 95],
  ['Souvenirs', 74],
].entries()) {
  const date = iso(addDays(new Date(`${trip}T00:00:00Z`), i === 0 ? -20 : i));
  if (inRange(date)) add({ title, amount, type: 'expense', date, vaultId: vault['Travel Fund'], tagIds: [tag['Travel']] });
}

// Monthly transfers, each as an expense leg and an income leg. The card is paid off with what it spent last month.
const transfer = (date, amount, from, to) => {
  add({ title: `To ${to}`, amount, type: 'expense', date, vaultId: vault[from], isTransfer: 1 });
  add({ title: `From ${from}`, amount, type: 'income', date, vaultId: vault[to], isTransfer: 1 });
};
for (let m = 0; m < 13; m++) {
  const first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + m, 1));
  const at = (day) => iso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day)));
  const monthKey = iso(first).slice(0, 7);
  const cardSpend = expenses.filter((e) => e.vaultId === vault['Credit Card'] && e.type === 'expense' && e.date?.startsWith(monthKey)).reduce((s, e) => s + e.amount, 0);
  const plan = [
    [at(26), money(between(450, 650)), 'Main Stash', 'Savings'],
    [at(27), 150, 'Main Stash', 'Travel Fund'],
    [at(2), money(between(65, 90)), 'Main Stash', 'Cash'],
    [at(28), money(cardSpend), 'Main Stash', 'Credit Card'],
  ];
  for (const [date, amount, from, to] of plan) if (inRange(date) && amount > 0) transfer(date, amount, from, to);
}

// ---------- debts and adventures ----------
const debts = [
  // type 'income' = someone owes the user, 'expense' = the user owes someone.
  ['Lent to Rafi', 150, 'income', 'Paid for the group dinner', -40, 0],
  ['Sam: concert tickets', 85, 'income', null, 12, 0],
  ['Old laptop sale (instalment)', 300, 'income', 'Second of three payments', 25, 0],
  ['Borrowed from Mom', 400, 'expense', 'Pay back after bonus', 60, 0],
  ['Flatmate utilities share', 62.5, 'expense', null, -5, 0],
  ['Lent to Nadia', 200, 'income', 'Returned in cash', -120, 1],
  ['Bike repair split', 45, 'expense', null, -200, 1],
  ['Concert refund from Tom', 70, 'income', null, -75, 1],
].map(([title, amount, type, notes, due, completed]) => ({ id: uuid(), title, amount, type, notes, dueDate: iso(addDays(today, due)), completed }));

const adventures = [
  {
    name: "Cox's Bazar weekend",
    flavorText: 'Sea, sand and seafood',
    fund: 600,
    startDate: iso(addDays(today, -165)),
    endDate: iso(addDays(today, -160)),
    completedAt: `${iso(addDays(today, -159))} 18:00:00`,
    items: [
      ['Bus tickets', 60, 64],
      ['Hotel', 280, 310],
      ['Seafood dinner', 70, 88],
      ['Beach gear', 40, 35],
      ['Souvenirs', 50, 74],
    ],
  },
  {
    name: 'Tokyo 2027',
    flavorText: 'Cherry blossom season',
    fund: 3500,
    startDate: '2027-03-25',
    endDate: '2027-04-06',
    completedAt: null,
    items: [
      ['Flights', 1100, 1040],
      ['Hotel', 1200, null],
      ['Rail pass', 280, 262],
      ['Pocket wifi', 60, null],
      ['Food budget', 600, null],
      ['Travel insurance', 90, null],
    ],
  },
  {
    name: 'Home office upgrade',
    flavorText: 'Finally a proper desk',
    fund: 900,
    startDate: null,
    endDate: null,
    completedAt: null,
    items: [
      ['Standing desk', 450, 429],
      ['Monitor arm', 70, 64],
      ['Chair', 320, null],
      ['Desk lamp', 45, 39],
    ],
  },
].map((a) => ({ ...a, id: uuid() }));

// ---------- write ----------
(async () => {
  fs.rmSync(out, { force: true });
  const ds = new DataSource({ type: 'better-sqlite3', database: out, migrations, migrationsRun: true });
  await ds.initialize();
  await ds.destroy();

  const db = new Database(out);
  db.pragma('foreign_keys = ON');
  const insert = (table, row) => {
    const keys = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${keys.map((k) => `"${k}"`).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(Object.values(row));
  };
  const created = (date) => ({ createdAt: stamp(date), updatedAt: stamp(date) });

  db.transaction(() => {
    insert('users', { id: userId, name: 'Demo User', email, avatar: 'retro:Knight', password: null, hasOnboarded: 1, ...created(startIso) });
    for (const v of vaults)
      insert('vaults', { id: v.id, userId, name: v.name, monthlyBudget: v.budget, description: '', icon: v.icon, backgroundColor: v.color, isDefault: v.isDefault ?? 0, ...created(startIso) });
    for (const t of tags) insert('tags', { id: t.id, userId, name: t.name, icon: t.icon, backgroundColor: t.color, ...created(startIso) });
    for (const e of expenses) {
      const when = e.date ?? e.startDate;
      const { tagIds, ...row } = e;
      insert('expenses', { ...row, userId, ...created(when) });
      for (const tagId of new Set(tagIds)) insert('transaction_tags', { transactionId: e.id, tagId, ...created(when) });
    }
    for (const s of skips) insert('recurring_occurrence_skips', { ...s, userId, ...created(s.date) });
    for (const d of debts) insert('debts', { ...d, userId, ...created(addDays(today, -90).toISOString().slice(0, 10)) });
    insert('user_preferences', {
      id: uuid(),
      userId,
      showIncome: 1,
      showExpense: 1,
      pushEnabled: 0,
      aiTransactionEntryEnabled: 0,
      monthlyRecapDay: 1,
      lastRecapMonth: iso(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1))).slice(0, 7),
      requireAiParseApproval: 0,
      aiFallbackEnabled: 1,
      ...created(startIso),
    });
    for (const a of adventures) {
      const { items, ...row } = a;
      insert('adventures', { ...row, userId, ...created(startIso) });
      items.forEach(([name, plannedCost, actualCost], sortOrder) =>
        insert('adventure_items', { id: uuid(), userId, adventureId: a.id, name, plannedCost, actualCost, isBought: actualCost == null ? 0 : 1, sortOrder, ...created(startIso) }),
      );
    }
  })();

  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  const balances = db
    .prepare(
      `SELECT v.name, ROUND(SUM(CASE WHEN e.type = 'income' THEN e.amount ELSE -e.amount END), 2) AS balance FROM vaults v LEFT JOIN expenses e ON e.vaultId = v.id AND e.date IS NOT NULL GROUP BY v.id`,
    )
    .all();

  console.log(`Wrote ${out} for ${email} (${startIso} to ${todayIso})`);
  console.log(['users', 'vaults', 'tags', 'expenses', 'transaction_tags', 'recurring_occurrence_skips', 'debts', 'adventures', 'adventure_items'].map((t) => `${t}: ${count(t)}`).join(', '));
  console.log('Vault balances:', balances.map((b) => `${b.name} ${b.balance}`).join(', '));
  db.close();
})();
