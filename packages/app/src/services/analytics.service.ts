import { AnalyticsRepository, AnalyticsRow, DateRange } from '../repositories/analytics.repository';
import { analyticsRepository } from '../repositories';

// Enough to cover every tag a person plausibly uses in a month.
const TAG_SPEND_LIMIT = 50;

/**
 * Read-only spending analytics. The repository is injected (defaults to the
 * shared singleton) so the service can be unit-tested against a mock.
 */
export class AnalyticsService {
  constructor(private readonly analytics: AnalyticsRepository = analyticsRepository) {}

  monthly(userId: string, year: number, vaultIds?: string[]): Promise<AnalyticsRow[]> {
    return this.analytics.monthlyByYear(userId, year, vaultIds);
  }

  yearly(userId: string, vaultIds?: string[]): Promise<AnalyticsRow[]> {
    return this.analytics.yearly(userId, vaultIds);
  }

  /** All-time totals per month, vault and type. */
  monthlyByVault(userId: string, vaultIds?: string[]): Promise<{ month: string; vaultId: string | null; type: string; total: number }[]> {
    return this.analytics.byMonthAndVault(userId, vaultIds);
  }

  /** All-time expense total per tag, biggest first. The null tag is untagged spending. */
  tagExpenses(userId: string, vaultIds?: string[]): Promise<{ tag: string | null; total: number }[]> {
    return this.analytics.expensesByTag(userId, vaultIds);
  }

  tags(userId: string, year: number, vaultIds?: string[]): Promise<AnalyticsRow[]> {
    return this.analytics.tagsByYear(userId, year, vaultIds);
  }

  /** Expense total per tag in the range, biggest first. */
  tagSpend(userId: string, range: DateRange): Promise<{ tag: string; total: number; count: number }[]> {
    return this.analytics.tagTotals(userId, range, 'expense', TAG_SPEND_LIMIT);
  }

  /** Expense total per vault in the range, next to its monthly budget. */
  vaultSpend(userId: string, range: DateRange): Promise<{ vault: string; monthlyBudget: number | null; spent: number }[]> {
    return this.analytics.vaultSpend(userId, range);
  }
}
