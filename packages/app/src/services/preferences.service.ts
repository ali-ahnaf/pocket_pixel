import { UpdateUserPreferenceInput } from '@expense-tracker/shared';
import { UserPreference } from '../entities/UserPreference.entity';
import { PreferencesRepository } from '../repositories/preferences.repository';
import { preferencesRepository } from '../repositories';
import { logger } from '.';

export type { UpdateUserPreferenceInput };

/**
 * Business logic for user preferences. A row is created lazily the first time a
 * user reads or updates their preferences. The repository is injected (defaults
 * to the shared singleton) so the service can be unit-tested against a mock.
 */
export class PreferencesService {
  constructor(private readonly preferences: PreferencesRepository = preferencesRepository) {}

  async getOrCreate(userId: string): Promise<UserPreference> {
    const existing = await this.preferences.findByUserId(userId);
    if (existing) return existing;

    const created = this.preferences.createEntity({ userId, showIncome: false, showExpense: false, pushEnabled: false, aiTransactionEntryEnabled: false, aiFallbackEnabled: true });
    try {
      return await this.preferences.save(created);
    } catch (err) {
      // Several screens ask for the row on first launch. The one that lost the race hits the unique userId index, so use the row the winner made.
      const winner = await this.preferences.findByUserId(userId);
      if (winner) return winner;
      throw err;
    }
  }

  async update(userId: string, input: UpdateUserPreferenceInput): Promise<UserPreference> {
    const preference = await this.getOrCreate(userId);

    if (input.showIncome !== undefined) preference.showIncome = input.showIncome;
    if (input.showExpense !== undefined) preference.showExpense = input.showExpense;
    if (input.pushEnabled !== undefined) preference.pushEnabled = input.pushEnabled;
    if (input.aiTransactionEntryEnabled !== undefined) preference.aiTransactionEntryEnabled = input.aiTransactionEntryEnabled;
    if (input.monthlyRecapDay !== undefined) preference.monthlyRecapDay = input.monthlyRecapDay;
    if (input.requireAiParseApproval !== undefined) preference.requireAiParseApproval = input.requireAiParseApproval;
    if (input.aiFallbackEnabled !== undefined) preference.aiFallbackEnabled = input.aiFallbackEnabled;

    const saved = await this.preferences.save(preference);
    logger.info('Updated user preferences', { userId });
    return saved;
  }

  /** Records that the recap for `month` (`YYYY-MM`) was delivered, so it is not generated again. */
  async markRecapDelivered(userId: string, month: string): Promise<void> {
    const preference = await this.getOrCreate(userId);
    preference.lastRecapMonth = month;
    await this.preferences.save(preference);
  }
}
