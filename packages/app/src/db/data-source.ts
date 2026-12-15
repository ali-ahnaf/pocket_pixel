import * as SQLite from 'expo-sqlite';
import { DataSource } from 'typeorm';
import { User } from '../entities/User.entity';
import { Expense } from '../entities/Expense.entity';
import { Vault } from '../entities/Vault.entity';
import { Tag } from '../entities/Tag.entity';
import { TransactionTag } from '../entities/TransactionTag.entity';
import { RecurringOccurrenceSkip } from '../entities/RecurringOccurrenceSkip.entity';
import { Debt } from '../entities/Debt.entity';
import { UserPreference } from '../entities/UserPreference.entity';
import { VaultGmailWatcher } from '../entities/VaultGmailWatcher.entity';
import { PendingGmailExpense } from '../entities/PendingGmailExpense.entity';
import { Adventure } from '../entities/Adventure.entity';
import { AdventureItem } from '../entities/AdventureItem.entity';
import { EmailTemplate } from '../entities/EmailTemplate.entity';
import { AchievementAward } from '../entities/AchievementAward.entity';
import { InitialSchema1791849600000 } from '../migrations/1791849600000-InitialSchema';
import { AddGmailWatchers1791936000000 } from '../migrations/1791936000000-AddGmailWatchers';
import { AddWatcherTransactionDay1792022400000 } from '../migrations/1792022400000-AddWatcherTransactionDay';
import { AddWatcherTagKeywords1792108800000 } from '../migrations/1792108800000-AddWatcherTagKeywords';
import { AddMonthlyRecap1792195200000 } from '../migrations/1792195200000-AddMonthlyRecap';
import { AllowManyWatchersPerVault1792281600000 } from '../migrations/1792281600000-AllowManyWatchersPerVault';
import { AddRequireAiParseApproval1792368000000 } from '../migrations/1792368000000-AddRequireAiParseApproval';
import { AddAdventures1792454400000 } from '../migrations/1792454400000-AddAdventures';
import { AddTransferFlag1792540800000 } from '../migrations/1792540800000-AddTransferFlag';
import { AddPendingReceivedAt1792627200000 } from '../migrations/1792627200000-AddPendingReceivedAt';
import { DropWatcherTagKeywords1792713600000 } from '../migrations/1792713600000-DropWatcherTagKeywords';
import { AddEmailTemplates1792800000000 } from '../migrations/1792800000000-AddEmailTemplates';
import { AddSmsListeners1792886400000 } from '../migrations/1792886400000-AddSmsListeners';
import { AddEmailTemplateType1792972800000 } from '../migrations/1792972800000-AddEmailTemplateType';
import { WipeGmailForImap1793059200000 } from '../migrations/1793059200000-WipeGmailForImap';
import { AddEmailTemplateTagIds1793145600000 } from '../migrations/1793145600000-AddEmailTemplateTagIds';
import { AddAchievementAwards1793232000000 } from '../migrations/1793232000000-AddAchievementAwards';
import { getRandomValues } from 'expo-crypto';

// TypeORM generates uuid primary keys with `uuid`, which needs crypto.getRandomValues. Hermes does not provide it.
globalThis.crypto ??= { getRandomValues } as unknown as Crypto;

export const AppDataSource = new DataSource({
  type: 'expo',
  driver: SQLite,
  database: 'pocket_pixel.db',
  entities: [
    User,
    Expense,
    Vault,
    Tag,
    TransactionTag,
    RecurringOccurrenceSkip,
    Debt,
    UserPreference,
    VaultGmailWatcher,
    PendingGmailExpense,
    Adventure,
    AdventureItem,
    EmailTemplate,
    AchievementAward,
  ],
  migrations: [
    InitialSchema1791849600000,
    AddGmailWatchers1791936000000,
    AddWatcherTransactionDay1792022400000,
    AddWatcherTagKeywords1792108800000,
    AddMonthlyRecap1792195200000,
    AllowManyWatchersPerVault1792281600000,
    AddRequireAiParseApproval1792368000000,
    AddAdventures1792454400000,
    AddTransferFlag1792540800000,
    AddPendingReceivedAt1792627200000,
    DropWatcherTagKeywords1792713600000,
    AddEmailTemplates1792800000000,
    AddSmsListeners1792886400000,
    AddEmailTemplateType1792972800000,
    WipeGmailForImap1793059200000,
    AddEmailTemplateTagIds1793145600000,
    AddAchievementAwards1793232000000,
  ],
  migrationsRun: true,
  synchronize: false,
  logging: false,
});
