import { GmailLabelDto, OAuthCredentialsStatusDto } from '@expense-tracker/shared';
import { AppError } from '../errors/app-error';
import { VaultGmailWatcher } from '../entities/VaultGmailWatcher.entity';
import { gmailConnectionStore, type GmailConnection, type GmailConnectionStore } from '../lib/gmail/connection-store';
import { parseWithTemplates } from '../lib/gmail/email-template';
import { parseRawMessage, type GmailMessageContent } from '../lib/gmail/message';
import { ImapAuthError, ImapCommandError, openImapSession, type ImapSession, type OpenImapSession } from '../lib/imap/client';
import type { EmailTemplate } from '../entities/EmailTemplate.entity';
import { EmailTemplatesRepository } from '../repositories/email-templates.repository';
import { PendingGmailExpenseRepository } from '../repositories/pending-gmail-expense.repository';
import { TagsRepository } from '../repositories/tags.repository';
import { VaultGmailWatchersRepository } from '../repositories/vault-gmail-watchers.repository';
import { emailTemplatesRepository, pendingGmailExpenseRepository, tagsRepository, vaultGmailWatchersRepository } from '../repositories';
import type { TransactionsService } from './transactions.service';
import type { GamificationService } from './gamification.service';
import { gamificationService, logger, transactionsService } from '.';

export interface GmailSyncResult {
  /** Emails added to the review queue. */
  readonly enqueued: number;
  /** Emails a template matched and logged as transactions straight away; they never enter the queue. */
  readonly logged: number;
  readonly syncedAt: number | null;
}

/** A recent message in a watched folder, for the manual "parse this email" list. */
export interface GmailRecentMessage {
  readonly id: string;
  readonly subject: string | null;
  /** ISO time Gmail received the message, null when Gmail omits it. */
  readonly receivedAt: string | null;
}

/**
 * Each sync re-reads this much before the previous sync's start, so mail Gmail
 * indexed a little late is not missed. Re-seen messages are deduped by the
 * pending queue's unique index.
 */
const SYNC_OVERLAP_MS = 10 * 60 * 1000;

const RECONNECT_MESSAGE = 'Gmail rejected the app password, please reconnect';

const GMAIL_IMAP_HOST = 'imap.gmail.com';

/** The shared IMAP session is logged out after this long without a call. */
const IDLE_CLOSE_MS = 60 * 1000;

/** How far back the manual "recent emails" list looks. */
const RECENT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** A message `sync` matched to a listener, waiting to be queued. */
interface SyncCandidate {
  readonly folder: string;
  readonly gmailMessageId: string;
  readonly subject: string;
  readonly receivedAt: string;
  readonly watcher: VaultGmailWatcher;
}

/**
 * Gmail on the phone, read over IMAP with an app password. The server version is
 * push-driven (Pub/Sub watch + webhook); a phone cannot receive those, so `sync`
 * polls each watched folder (a Gmail label shows up as an IMAP folder) for mail
 * newer than the last sync and runs when the app comes to the foreground. A matching
 * message is enqueued as a `PendingGmailExpense` pointer keyed by Gmail's
 * `X-GM-MSGID`, which is the same in every folder; the body is re-fetched and parsed
 * with AI only when the user reviews it. Public calls share one IMAP session, run
 * one at a time (the client allows a single command in flight), and the session is
 * logged out after a minute idle or when the account is connected or disconnected.
 * The session opener and the connection store are injected so the service is
 * unit-testable without the network.
 */
export class GmailService {
  private readonly runningSyncs = new Map<string, Promise<GmailSyncResult>>();
  // ponytail: one session for the device, not per user; the app has a single signed-in user and connect/disconnect drop it.
  private shared: ImapSession | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  /** Tail of the queue of calls waiting for the shared session. */
  private lock: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly connections: GmailConnectionStore = gmailConnectionStore,
    private readonly watchers: VaultGmailWatchersRepository = vaultGmailWatchersRepository,
    private readonly pending: PendingGmailExpenseRepository = pendingGmailExpenseRepository,
    private readonly openSession: OpenImapSession = openImapSession,
    private readonly templates: EmailTemplatesRepository = emailTemplatesRepository,
    private readonly tags: TagsRepository = tagsRepository,
    private readonly transactions: TransactionsService = transactionsService,
    private readonly gamification: GamificationService = gamificationService,
  ) {}

  /** Same shape as the web's OAuth status. There is no client id/secret to bring, so `configured` is always true. */
  async getStatus(userId: string): Promise<OAuthCredentialsStatusDto> {
    const connection = await this.connections.get(userId);
    return {
      configured: true,
      connected: !!connection && !connection.reconnectRequired,
      googleEmail: connection?.email,
      reconnectRequired: !!connection?.reconnectRequired,
    };
  }

  /**
   * Logs in with the address and app password and, only when Gmail accepts them, links the account to this
   * user. Switching to a different address resets the sync baseline so the new mailbox is not read from the
   * old account's cursor.
   */
  async connect(userId: string, email: string, appPassword: string): Promise<OAuthCredentialsStatusDto> {
    const address = email.trim();
    // Google shows app passwords in groups of four separated by spaces.
    const password = appPassword.replace(/\s+/g, '');
    // New credentials must never ride on the old login.
    await this.dropSessionWhenIdle();
    try {
      const session = await this.openSession({ host: GMAIL_IMAP_HOST, user: address, password });
      await session.logout();
    } catch (err) {
      if (err instanceof ImapAuthError) throw new AppError('Gmail rejected that address or app password', 401);
      throw err;
    }

    const existing = await this.connections.get(userId);
    const sameAccount = existing?.email.toLowerCase() === address.toLowerCase();
    await this.connections.set(userId, { email: address, appPassword: password, host: GMAIL_IMAP_HOST, syncedAt: sameAccount ? existing.syncedAt : null, reconnectRequired: false });
    logger.info('Connected Gmail', { userId });
    return this.getStatus(userId);
  }

  /** Forgets the stored address and app password. Listeners and queued items stay. */
  async disconnect(userId: string): Promise<void> {
    await this.dropSessionWhenIdle();
    await this.connections.remove(userId);
  }

  /** Lists the mailbox's selectable folders (Gmail labels) so the settings screen can offer a picker. The id is the folder path. */
  listLabels(userId: string): Promise<GmailLabelDto[]> {
    return this.withSession(userId, async (session) => (await session.listFolders()).filter((folder) => folder.selectable).map((folder) => ({ id: folder.path, name: folder.path })));
  }

  /** One message's decoded content, or null when it no longer exists in `folder` (deleted from the mailbox). */
  fetchContent(userId: string, folder: string, gmailMessageId: string): Promise<GmailMessageContent | null> {
    return this.withSession(userId, (session) => this.readContent(session, folder, gmailMessageId));
  }

  /** The newest `limit` messages in `folder` from the last 30 days, newest first, regardless of the sync baseline. */
  listRecentMessages(userId: string, folder: string, limit = 10): Promise<GmailRecentMessage[]> {
    return this.withSession(userId, async (session) => {
      await session.examine(folder);
      // UIDs grow with arrival order, so the newest messages have the highest UIDs.
      const uids = (await session.searchSince(new Date(Date.now() - RECENT_WINDOW_MS))).slice(-limit);
      if (uids.length === 0) return [];

      const messages = await session.fetchHeaders(uids);
      return messages
        .map((message) => ({ id: message.gmailMessageId, subject: parseRawMessage(message.raw).subject || null, receivedAt: message.internalDate }))
        .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
    });
  }

  /**
   * The listener whose settings parse a message the user picked from `listRecentMessages`. The user chose
   * the message, so when no listener's subject filter matches, the folder's first listener is used.
   */
  async findWatcherForMessage(userId: string, folder: string, subject: string): Promise<VaultGmailWatcher> {
    const watchers = await this.watchers.findManyForUser(userId);
    const watcher = matchWatcher(watchers, [folder], subject) ?? watchers.find((w) => w.gmailLabelId === folder);
    if (!watcher) throw new AppError('No listener watches this label', 400);
    return watcher;
  }

  /**
   * Polls Gmail for new matching mail. Calls made while a sync for the user is running share it.
   * Resolves with how many emails were queued and the saved sync time (null when Gmail is not connected).
   */
  sync(userId: string): Promise<GmailSyncResult> {
    const running = this.runningSyncs.get(userId);
    if (running) return running;

    const run = this.runSync(userId).finally(() => this.runningSyncs.delete(userId));
    this.runningSyncs.set(userId, run);
    return run;
  }

  private async runSync(userId: string): Promise<GmailSyncResult> {
    const connection = await this.connections.get(userId);
    if (!connection || connection.reconnectRequired) return { enqueued: 0, logged: 0, syncedAt: connection?.syncedAt ?? null };

    const startedAt = Date.now();
    const watchers = await this.watchers.findManyForUser(userId);

    // Like the server's watch, only mail from now on is imported: the first sync
    // (or one with nothing to watch) just sets the baseline.
    if (watchers.length === 0 || connection.syncedAt === null) {
      await this.connections.set(userId, { ...connection, syncedAt: startedAt });
      return { enqueued: 0, logged: 0, syncedAt: startedAt };
    }

    const cutoff = connection.syncedAt - SYNC_OVERLAP_MS;
    const templatesByWatcher = new Map<string, EmailTemplate[]>();
    for (const template of await this.templates.findManyForUser(userId)) {
      templatesByWatcher.set(template.watcherId, [...(templatesByWatcher.get(template.watcherId) ?? []), template]);
    }

    const { enqueued, logged, scanned } = await this.withSession(userId, async (session) => {
      // The same message can sit in several folders (Gmail labels). It is queued once: a listener with a subject filter beats a
      // catch-all one, as within a label, and otherwise the first folder read wins.
      const candidates = new Map<string, SyncCandidate>();
      let scanned = 0;
      for (const folder of new Set(watchers.map((watcher) => watcher.gmailLabelId))) {
        // A label deleted in Gmail fails EXAMINE with NO. Skip it so the other listeners keep syncing; a dropped
        // connection is a different error and still fails the whole sync, so syncedAt never skips unread mail.
        try {
          await session.examine(folder);
        } catch (err) {
          if (!(err instanceof ImapCommandError)) throw err;
          logger.warn('Gmail folder missing, listener skipped', { userId, folder });
          continue;
        }
        // SINCE only has day granularity, so the exact cutoff is applied to INTERNALDATE below.
        const uids = await session.searchSince(new Date(cutoff));
        if (uids.length === 0) continue;

        for (const message of await session.fetchHeaders(uids)) {
          if (Date.parse(message.internalDate) <= cutoff) continue;
          scanned += 1;

          const subject = parseRawMessage(message.raw).subject;
          const watcher = matchWatcher(watchers, [folder], subject);
          const existing = candidates.get(message.gmailMessageId);
          if (!watcher || (existing && (existing.watcher.subjectFilter || !watcher.subjectFilter))) continue;
          candidates.set(message.gmailMessageId, { folder, gmailMessageId: message.gmailMessageId, subject, receivedAt: message.internalDate, watcher });
        }
      }

      let enqueued = 0;
      let logged = 0;
      for (const { folder, gmailMessageId, subject, receivedAt, watcher } of candidates.values()) {
        const created = await this.pending.insertIfNotExists(userId, {
          gmailMessageId,
          vaultId: watcher.vaultId,
          subject: subject || null,
          guidanceHint: watcher.guidanceHint,
          transactionDay: watcher.transactionDay,
          watcherId: watcher.id,
          receivedAt,
        });
        if (!created) continue;

        // The row is inserted first: it is the dedupe gate, so the overlap re-read cannot log the same email twice.
        if (await this.logFromTemplates(userId, session, folder, watcher, gmailMessageId, created.id, templatesByWatcher.get(watcher.id) ?? [])) logged += 1;
        else enqueued += 1;
      }
      return { enqueued, logged, scanned };
    });

    await this.connections.set(userId, { ...connection, syncedAt: startedAt });
    logger.info('Gmail sync finished', { userId, scanned, enqueued, logged });
    return { enqueued, logged, syncedAt: startedAt };
  }

  /**
   * Tries the listener's templates on a freshly queued email. On a match it logs the transaction and takes the
   * item off the queue, so no AI call and no tap are needed. Returns false when there are no templates, none
   * match, or anything fails (the item then stays queued for review and the sync carries on).
   */
  private async logFromTemplates(
    userId: string,
    session: ImapSession,
    folder: string,
    watcher: VaultGmailWatcher,
    gmailMessageId: string,
    pendingId: string,
    templates: EmailTemplate[],
  ): Promise<boolean> {
    if (templates.length === 0) return false;

    try {
      const content = await this.readContent(session, folder, gmailMessageId);
      if (!content) return false;

      const tags = await this.tags.findManyForUser(userId);
      const matched = parseWithTemplates(templates, content, new Set(tags.map((tag) => tag.id)));
      if (!matched) return false;

      const { title, amount, type, date, tagIds } = matched.parsed;
      const finalTagIds = tagIds.length > 0 ? tagIds : await this.transactions.tagIdsFromHistory(userId, title);
      await this.transactions.create(userId, { title, amount, type, date, tagIds: finalTagIds, vaultId: watcher.vaultId });
      await this.gamification.recordImport(userId);
      await this.pending.softDelete(userId, pendingId);
      logger.info('Logged Gmail email from template', { userId, templateId: matched.template.id });
      return true;
    } catch (err) {
      logger.warn('Template parse failed, email left in the queue', { userId, gmailMessageId, err });
      return false;
    }
  }

  /** Finds the message by its `X-GM-MSGID` in `folder` and decodes it; null when it is no longer there. */
  private async readContent(session: ImapSession, folder: string, gmailMessageId: string): Promise<GmailMessageContent | null> {
    await session.examine(folder);
    const [uid] = await session.searchGmailMessageId(gmailMessageId);
    if (uid === undefined) return null;

    const message = await session.fetchFull(uid);
    return message ? parseRawMessage(message.raw) : null;
  }

  /**
   * Runs `work` on the shared IMAP session, opening it when there is none, after every call queued before it.
   * Gmail rejecting the stored app password flags the connection for reconnect and throws a 401 `AppError`;
   * a connection already flagged fails the same way without a login attempt.
   */
  private withSession<T>(userId: string, work: (session: ImapSession) => Promise<T>): Promise<T> {
    return this.exclusive(() => this.runOnSession(userId, work, true));
  }

  /** Runs `task` after every task queued before it, so nothing touches the shared session while a command is in flight. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.lock.then(task);
    this.lock = run.catch(() => undefined);
    return run;
  }

  /** Drops the shared session once the running call is done. Callers outside the lock use this, never `dropSession`. */
  private dropSessionWhenIdle(): Promise<void> {
    return this.exclusive(() => this.dropSession());
  }

  private async runOnSession<T>(userId: string, work: (session: ImapSession) => Promise<T>, canRetry: boolean): Promise<T> {
    const connection = await this.connections.get(userId);
    if (!connection) throw new AppError('Gmail is not connected', 400);
    if (connection.reconnectRequired) throw new AppError(RECONNECT_MESSAGE, 401);

    clearTimeout(this.idleTimer);
    const reused = this.shared !== null;
    try {
      this.shared ??= await this.openSession({ host: connection.host, user: connection.email, password: connection.appPassword });
      return await work(this.shared);
    } catch (err) {
      // A NO/BAD answer or our own error leaves the socket usable.
      if (err instanceof ImapCommandError || err instanceof AppError) throw err;
      await this.dropSession();
      if (err instanceof ImapAuthError) await this.requireReconnect(userId, connection);
      // A reused socket may have gone stale (Gmail idle timeout, iOS backgrounding), so try once more on a fresh login.
      if (reused && canRetry) return this.runOnSession(userId, work, false);
      throw err;
    } finally {
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => void this.dropSessionWhenIdle(), IDLE_CLOSE_MS);
    }
  }

  /** Forgets the shared session and logs it out. */
  private async dropSession(): Promise<void> {
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
    const session = this.shared;
    this.shared = null;
    await session?.logout();
  }

  private async requireReconnect(userId: string, connection: GmailConnection): Promise<never> {
    await this.connections.set(userId, { ...connection, reconnectRequired: true });
    logger.warn('Gmail app password rejected, reconnect required', { userId });
    throw new AppError(RECONNECT_MESSAGE, 401);
  }
}

/**
 * The vault watcher to fire for a message, matched by folder + subject. Port of
 * the server's `matchWatcher`: a watcher with a `subjectFilter` matches only when
 * the subject contains it (case-insensitive) and wins over a catch-all watcher
 * in the same folder; ties go to the earliest-created watcher (rows come back in
 * `createdAt` order).
 */
const matchWatcher = (watchers: VaultGmailWatcher[], folders: string[], subject: string): VaultGmailWatcher | null => {
  const candidates = watchers.filter((watcher) => folders.includes(watcher.gmailLabelId));
  const subjectLower = subject.toLowerCase();
  const specific = candidates.find((watcher) => watcher.subjectFilter && subjectLower.includes(watcher.subjectFilter.toLowerCase()));
  return specific ?? candidates.find((watcher) => !watcher.subjectFilter) ?? null;
};
