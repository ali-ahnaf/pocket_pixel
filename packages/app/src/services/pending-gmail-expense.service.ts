import { PendingExpenseEmailDto, PendingGmailExpenseDto } from '@expense-tracker/shared';
import { AppError } from '../errors/app-error';
import type { PendingGmailExpense } from '../entities/PendingGmailExpense.entity';
import type { VaultGmailWatcher } from '../entities/VaultGmailWatcher.entity';
import { PendingGmailExpenseRepository } from '../repositories/pending-gmail-expense.repository';
import { parseWithTemplates } from '../lib/gmail/email-template';
import { EmailTemplatesRepository } from '../repositories/email-templates.repository';
import { PreferencesRepository } from '../repositories/preferences.repository';
import { TagsRepository } from '../repositories/tags.repository';
import { VaultGmailWatchersRepository } from '../repositories/vault-gmail-watchers.repository';
import { emailTemplatesRepository, pendingGmailExpenseRepository, preferencesRepository, tagsRepository, vaultGmailWatchersRepository } from '../repositories';
import type { AiService, EmailExtractOutcome } from './ai.service';
import type { GmailService } from './gmail.service';
import type { TransactionsService } from './transactions.service';
import type { GamificationService } from './gamification.service';
import { aiService, gamificationService, gmailService, logger, transactionsService } from '.';

/**
 * Business logic for the Gmail bank-alert review queue. Port of
 * packages/api/src/services/pending-gmail-expense.service.ts, plus `parse`,
 * which the web runs in its review modal: the AI extraction, creating the
 * transaction and resolving the item now live here so screens only call one method.
 */
export class PendingGmailExpenseService {
  constructor(
    private readonly pending: PendingGmailExpenseRepository = pendingGmailExpenseRepository,
    private readonly tags: TagsRepository = tagsRepository,
    private readonly gmail: GmailService = gmailService,
    private readonly ai: AiService = aiService,
    private readonly transactions: TransactionsService = transactionsService,
    private readonly templates: EmailTemplatesRepository = emailTemplatesRepository,
    private readonly preferences: PreferencesRepository = preferencesRepository,
    private readonly watchers: VaultGmailWatchersRepository = vaultGmailWatchersRepository,
    private readonly gamification: GamificationService = gamificationService,
  ) {}

  async list(userId: string): Promise<PendingGmailExpenseDto[]> {
    const rows = await this.pending.findManyForUser(userId);
    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      gmailMessageId: row.gmailMessageId,
      vaultId: row.vaultId,
      vaultName: row.vault?.name ?? 'Unknown vault',
      subject: row.subject ?? null,
      guidanceHint: row.guidanceHint,
      receivedAt: row.receivedAt ?? row.createdAt.toISOString(),
      watcherId: row.watcherId,
    }));
  }

  /** Re-fetches the Gmail message body for review, or reads a queued SMS from its row. Persists nothing. */
  async getEmail(userId: string, id: string): Promise<PendingExpenseEmailDto> {
    const row = await this.pending.findByIdForUser(userId, id);
    if (!row) throw new AppError('Pending expense not found', 404);

    // An SMS keeps its body in the row, so it needs no network.
    if (row.source === 'sms') return { from: row.smsSender ?? '', subject: '', bodyText: row.smsBody ?? '', emailDate: row.receivedAt ?? row.createdAt.toISOString() };
    // The message lives in the folder its listener watches; a removed listener leaves nothing to look in.
    const watcher = row.watcherId ? await this.watchers.findOneForUser(userId, row.watcherId) : null;
    if (!watcher) throw new AppError('This email is no longer in Gmail. Dismiss it.', 404);
    return this.fetchEmail(userId, watcher.gmailLabelId, row.gmailMessageId, 'This email is no longer in Gmail. Dismiss it.');
  }

  /** True when one of the item's listener templates fits `email`. Same check sync and parse use; persists nothing. */
  async hasMatchingTemplate(userId: string, id: string, email: PendingExpenseEmailDto): Promise<boolean> {
    const row = await this.findRow(userId, id);
    if (!row.watcherId) return false;
    const [tags, templates] = await Promise.all([this.tags.findManyForUser(userId), this.templates.findManyForWatcher(userId, row.watcherId)]);
    return parseWithTemplates(templates, email, new Set(tags.map((tag) => tag.id))) !== null;
  }

  /** Fetches any Gmail message from `folder` for display, outside the queue. Persists nothing. */
  getMessageEmail(userId: string, folder: string, gmailMessageId: string): Promise<PendingExpenseEmailDto> {
    return this.fetchEmail(userId, folder, gmailMessageId, 'This email is no longer in Gmail.');
  }

  private async fetchEmail(userId: string, folder: string, gmailMessageId: string, missingMessage: string): Promise<PendingExpenseEmailDto> {
    const content = await this.gmail.fetchContent(userId, folder, gmailMessageId);
    if (!content) throw new AppError(missingMessage, 404);

    return {
      from: content.from,
      subject: content.subject,
      bodyText: content.bodyText,
      emailDate: content.emailDate ?? new Date().toISOString(),
    };
  }

  /**
   * Runs the AI extractor on the reviewed email. Persists nothing, so the
   * result can be shown to the user for approval before it is logged.
   */
  async extract(userId: string, id: string, email: PendingExpenseEmailDto): Promise<EmailExtractOutcome> {
    const row = await this.findRow(userId, id);
    return this.extractFor(userId, row, row.watcherId, email);
  }

  /**
   * Runs the AI extractor and, on a match, creates the transaction in the
   * item's vault and resolves the item. Any other outcome leaves the item in
   * the queue.
   */
  async parse(userId: string, id: string, email: PendingExpenseEmailDto): Promise<EmailExtractOutcome> {
    const row = await this.findRow(userId, id);
    const outcome = await this.extractFor(userId, row, row.watcherId, email);
    if (outcome.status !== 'success') return outcome;

    const { title, amount, type, date, tagIds } = outcome.parsed;
    await this.transactions.create(userId, { title, amount, type, date, tagIds, vaultId: row.vaultId });
    await this.gamification.recordImport(userId);
    await this.resolve(userId, id);
    return outcome;
  }

  /**
   * Parses an email the user picked from a watched label, outside the queue, so it works even when the
   * email was parsed or dismissed before. Uses the label listener's settings and vault. With `create`
   * false nothing is saved, so the result can be approved in the log form first.
   */
  async parseMessage(userId: string, labelId: string, email: PendingExpenseEmailDto, create: boolean): Promise<{ outcome: EmailExtractOutcome; vaultId: string }> {
    const watcher = await this.gmail.findWatcherForMessage(userId, labelId, email.subject);
    const outcome = await this.extractFor(userId, watcher, watcher.id, email);
    if (outcome.status === 'success' && create) {
      const { title, amount, type, date, tagIds } = outcome.parsed;
      await this.transactions.create(userId, { title, amount, type, date, tagIds, vaultId: watcher.vaultId });
      await this.gamification.recordImport(userId);
    }
    return { outcome, vaultId: watcher.vaultId };
  }

  private async findRow(userId: string, id: string): Promise<PendingGmailExpense> {
    const row = await this.pending.findByIdForUser(userId, id);
    if (!row) throw new AppError('Pending expense not found', 404);
    return row;
  }

  /**
   * Local templates first: the listener's templates are tried in order and a match needs no network. Otherwise the
   * email goes to AI, unless the user turned the AI fallback off, in which case it stays `unmatched`.
   * `watcherId` is null for rows queued before templates existed, which skip the template step.
   */
  private async extractFor(
    userId: string,
    row: Pick<PendingGmailExpense | VaultGmailWatcher, 'guidanceHint' | 'transactionDay'>,
    watcherId: string | null,
    email: PendingExpenseEmailDto,
  ): Promise<EmailExtractOutcome> {
    const [tags, templates, preference] = await Promise.all([
      this.tags.findManyForUser(userId),
      watcherId ? this.templates.findManyForWatcher(userId, watcherId) : [],
      this.preferences.findByUserId(userId),
    ]);

    const matched = parseWithTemplates(templates, email, new Set(tags.map((tag) => tag.id)));
    if (matched) {
      const { parsed } = matched;
      return { status: 'success', parsed: parsed.tagIds.length > 0 ? parsed : { ...parsed, tagIds: await this.transactions.tagIdsFromHistory(userId, parsed.title) } };
    }
    if (preference && !preference.aiFallbackEnabled) return { status: 'unmatched' };

    return this.ai.extractTransactionFromEmail(email, tags, row.guidanceHint, row.transactionDay);
  }

  /** Soft-deletes the pending row, scoped to `userId`. Used both on successful parse and on dismiss. */
  async resolve(userId: string, id: string): Promise<void> {
    const row = await this.pending.findByIdForUser(userId, id);
    if (!row) throw new AppError('Pending expense not found', 404);

    await this.pending.softDelete(userId, id);
    logger.info('Resolved pending Gmail expense', { userId, id });
  }
}
