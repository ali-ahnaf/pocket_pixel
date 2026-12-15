import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Gmail is now read over IMAP instead of the Gmail API. Listeners stored API label ids
 * (`gmailLabelId`) and queued items stored API message ids; IMAP needs folder paths and
 * `X-GM-MSGID`, and neither can be mapped from the old values. So the Gmail listeners,
 * their email templates and the queued Gmail items are soft-deleted and the user sets
 * them up again. SMS listeners share these tables and are left alone.
 *
 * This runs on users' phones and cannot be un-written there. Never edit it once
 * shipped; add a new migration for any schema change.
 */
export class WipeGmailForImap1793059200000 implements MigrationInterface {
  name = 'WipeGmailForImap1793059200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "email_templates" SET "deletedAt" = datetime('now') WHERE "deletedAt" IS NULL AND "watcherId" IN (SELECT "id" FROM "vault_gmail_watchers" WHERE "source" = 'gmail')`,
    );
    await queryRunner.query(`UPDATE "vault_gmail_watchers" SET "deletedAt" = datetime('now') WHERE "deletedAt" IS NULL AND "source" = 'gmail'`);
    await queryRunner.query(`UPDATE "pending_gmail_expenses" SET "deletedAt" = datetime('now') WHERE "deletedAt" IS NULL AND "source" = 'gmail'`);
  }

  public async down(): Promise<void> {
    // The wiped rows cannot be mapped back to Gmail API ids, so there is nothing to restore.
  }
}
