import { TransactionsRepository } from './transactions.repository';
import { UsersRepository } from './users.repository';
import { TagsRepository } from './tags.repository';
import { VaultsRepository } from './vaults.repository';
import { DebtsRepository } from './debts.repository';
import { AnalyticsRepository } from './analytics.repository';
import { RecurringRepository } from './recurring.repository';
import { PreferencesRepository } from './preferences.repository';
import { VaultGmailWatchersRepository } from './vault-gmail-watchers.repository';
import { PendingGmailExpenseRepository } from './pending-gmail-expense.repository';
import { BackupRepository } from './backup.repository';
import { AdventuresRepository } from './adventures.repository';
import { EmailTemplatesRepository } from './email-templates.repository';
import { GamificationRepository } from './gamification.repository';

export const transactionsRepository = new TransactionsRepository();
export const usersRepository = new UsersRepository();
export const tagsRepository = new TagsRepository();
export const vaultsRepository = new VaultsRepository();
export const debtsRepository = new DebtsRepository();
export const analyticsRepository = new AnalyticsRepository();
export const recurringRepository = new RecurringRepository();
export const preferencesRepository = new PreferencesRepository();
export const vaultGmailWatchersRepository = new VaultGmailWatchersRepository();
export const pendingGmailExpenseRepository = new PendingGmailExpenseRepository();
export const backupRepository = new BackupRepository();
export const adventuresRepository = new AdventuresRepository();
export const emailTemplatesRepository = new EmailTemplatesRepository();
export const gamificationRepository = new GamificationRepository();

export {
  TransactionsRepository,
  UsersRepository,
  TagsRepository,
  VaultsRepository,
  DebtsRepository,
  AnalyticsRepository,
  RecurringRepository,
  PreferencesRepository,
  VaultGmailWatchersRepository,
  PendingGmailExpenseRepository,
  BackupRepository,
  AdventuresRepository,
  EmailTemplatesRepository,
  GamificationRepository,
};
