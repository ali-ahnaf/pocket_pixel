import type { EmailTemplate } from '../entities/EmailTemplate.entity';
import type { VaultGmailWatcher } from '../entities/VaultGmailWatcher.entity';
import { parseWithTemplates } from '../lib/gmail/email-template';
import { smsCursorStore, smsInbox, type InboxSms, type SmsCursorStore, type SmsInbox } from '../lib/sms/inbox';
import { EmailTemplatesRepository } from '../repositories/email-templates.repository';
import { PendingGmailExpenseRepository } from '../repositories/pending-gmail-expense.repository';
import { TagsRepository } from '../repositories/tags.repository';
import { VaultGmailWatchersRepository } from '../repositories/vault-gmail-watchers.repository';
import { emailTemplatesRepository, pendingGmailExpenseRepository, tagsRepository, vaultGmailWatchersRepository } from '../repositories';
import type { TransactionsService } from './transactions.service';
import type { GamificationService } from './gamification.service';
import { gamificationService, logger, transactionsService } from '.';

export interface SmsSyncResult {
  /** SMS added to the review queue. */
  readonly enqueued: number;
  /** SMS a template matched and logged as transactions straight away; they never enter the queue. */
  readonly logged: number;
}

/** Each sync re-reads this much before the previous sync's start. Re-seen SMS are deduped by the queue's unique index. */
const SYNC_OVERLAP_MS = 10 * 60 * 1000;

// ponytail: reads the newest 500 SMS per sync, so a bigger backlog since the last sync skips its oldest. Page by date if that happens.
const SYNC_LIMIT = 500;

/** Shown in the review list, which has room for one line. */
const SUBJECT_LENGTH = 120;

/**
 * Bank alert SMS on Android. Same flow as `GmailService.sync`: polls the inbox for SMS newer than the last
 * sync, routes each to an SMS listener by sender, logs it straight away when one of the listener's templates
 * matches, and queues it for review otherwise. Unlike Gmail the SMS body is stored in the queue row, because
 * an SMS cannot be fetched again by id once the user deletes it. The inbox and cursor are injected for tests.
 */
export class SmsService {
  private readonly runningSyncs = new Map<string, Promise<SmsSyncResult>>();

  constructor(
    private readonly inbox: SmsInbox = smsInbox,
    private readonly cursors: SmsCursorStore = smsCursorStore,
    private readonly watchers: VaultGmailWatchersRepository = vaultGmailWatchersRepository,
    private readonly pending: PendingGmailExpenseRepository = pendingGmailExpenseRepository,
    private readonly templates: EmailTemplatesRepository = emailTemplatesRepository,
    private readonly tags: TagsRepository = tagsRepository,
    private readonly transactions: TransactionsService = transactionsService,
    private readonly gamification: GamificationService = gamificationService,
  ) {}

  /** False on iOS and in builds without the native module. */
  isAvailable(): boolean {
    return this.inbox.isAvailable();
  }

  hasPermission(): Promise<boolean> {
    return this.inbox.hasPermission();
  }

  requestPermission(): Promise<boolean> {
    return this.inbox.requestPermission();
  }

  /** The newest `limit` SMS from `sender`, for picking a sample in the template editor. Empty without permission. */
  async listRecent(sender: string, limit = 10): Promise<InboxSms[]> {
    if (!(await this.inbox.hasPermission())) return [];
    return this.inbox.read(0, sender, limit);
  }

  /** Polls the inbox for new matching SMS. Calls made while a sync for the user is running share it. */
  sync(userId: string): Promise<SmsSyncResult> {
    const running = this.runningSyncs.get(userId);
    if (running) return running;

    const run = this.runSync(userId).finally(() => this.runningSyncs.delete(userId));
    this.runningSyncs.set(userId, run);
    return run;
  }

  private async runSync(userId: string): Promise<SmsSyncResult> {
    if (!this.inbox.isAvailable() || !(await this.inbox.hasPermission())) return { enqueued: 0, logged: 0 };

    const startedAt = Date.now();
    const [syncedAt, watchers] = await Promise.all([this.cursors.get(userId), this.watchers.findManyForUser(userId, 'sms')]);

    // Like Gmail, only SMS from now on are imported: the first sync (or one with nothing to watch) just sets the baseline.
    if (watchers.length === 0 || syncedAt === null) {
      await this.cursors.set(userId, startedAt);
      return { enqueued: 0, logged: 0 };
    }

    const [messages, templates, tags] = await Promise.all([this.inbox.read(syncedAt - SYNC_OVERLAP_MS, null, SYNC_LIMIT), this.templates.findManyForUser(userId), this.tags.findManyForUser(userId)]);
    const tagIds = new Set(tags.map((tag) => tag.id));
    const templatesByWatcher = new Map<string, EmailTemplate[]>();
    for (const template of templates) templatesByWatcher.set(template.watcherId, [...(templatesByWatcher.get(template.watcherId) ?? []), template]);

    let enqueued = 0;
    let logged = 0;
    // Oldest first, so the queue keeps arrival order.
    for (const sms of [...messages].reverse()) {
      const watcher = matchSmsWatcher(watchers, sms);
      if (!watcher) continue;

      const receivedAt = new Date(sms.date).toISOString();
      const created = await this.pending.insertIfNotExists(userId, {
        gmailMessageId: `sms:${sms.id}`,
        source: 'sms',
        smsSender: sms.address,
        smsBody: sms.body,
        vaultId: watcher.vaultId,
        subject: sms.body.replace(/\s+/g, ' ').trim().slice(0, SUBJECT_LENGTH) || null,
        guidanceHint: watcher.guidanceHint,
        transactionDay: watcher.transactionDay,
        watcherId: watcher.id,
        receivedAt,
      });
      if (!created) continue;

      // The row is inserted first: it is the dedupe gate, so the overlap re-read cannot log the same SMS twice.
      if (await this.logFromTemplates(userId, watcher, sms, receivedAt, created.id, templatesByWatcher.get(watcher.id) ?? [], tagIds)) logged += 1;
      else enqueued += 1;
    }

    await this.cursors.set(userId, startedAt);
    logger.info('SMS sync finished', { userId, scanned: messages.length, enqueued, logged });
    return { enqueued, logged };
  }

  /** Same as Gmail's: on a template match the transaction is logged and the item leaves the queue. False leaves it queued. */
  private async logFromTemplates(
    userId: string,
    watcher: VaultGmailWatcher,
    sms: InboxSms,
    receivedAt: string,
    pendingId: string,
    templates: EmailTemplate[],
    tagIds: ReadonlySet<string>,
  ): Promise<boolean> {
    if (templates.length === 0) return false;

    try {
      const matched = parseWithTemplates(templates, { bodyText: sms.body, emailDate: receivedAt }, tagIds);
      if (!matched) return false;

      const { title, amount, type, date, tagIds: matchedTagIds } = matched.parsed;
      const finalTagIds = matchedTagIds.length > 0 ? matchedTagIds : await this.transactions.tagIdsFromHistory(userId, title);
      await this.transactions.create(userId, { title, amount, type, date, tagIds: finalTagIds, vaultId: watcher.vaultId });
      await this.gamification.recordImport(userId);
      await this.pending.softDelete(userId, pendingId);
      logger.info('Logged SMS from template', { userId, templateId: matched.template.id });
      return true;
    } catch (err) {
      logger.warn('Template parse failed, SMS left in the queue', { userId, err });
      return false;
    }
  }
}

/**
 * The SMS listener to fire for a message. The sender must equal the listener's `smsSender` (case-insensitive).
 * A listener with a body filter matches only when the body contains it and wins over a catch-all listener for
 * the same sender; ties go to the oldest listener (rows come back in `createdAt` order).
 */
// ponytail: exact sender match, so "+8801711..." and "01711..." differ. Normalise phone numbers if numeric senders need it.
export const matchSmsWatcher = (watchers: VaultGmailWatcher[], sms: Pick<InboxSms, 'address' | 'body'>): VaultGmailWatcher | null => {
  const sender = sms.address.trim().toLowerCase();
  const candidates = watchers.filter((watcher) => watcher.smsSender?.toLowerCase() === sender);
  const body = sms.body.toLowerCase();
  return candidates.find((watcher) => watcher.subjectFilter && body.includes(watcher.subjectFilter.toLowerCase())) ?? candidates.find((watcher) => !watcher.subjectFilter) ?? null;
};
