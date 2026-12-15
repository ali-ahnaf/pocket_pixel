import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * SMS listeners reuse the Gmail listener and queue tables. Existing rows default
 * to `gmail`. SMS listeners store an empty `gmailLabelId`, so that column keeps
 * its NOT NULL and no table rebuild is needed.
 *
 * This runs on users' phones and cannot be un-written there. Never edit it once
 * shipped; add a new migration for any schema change.
 */
export class AddSmsListeners1792886400000 implements MigrationInterface {
  name = 'AddSmsListeners1792886400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "vault_gmail_watchers" ADD COLUMN "source" varchar NOT NULL DEFAULT ('gmail')`);
    await queryRunner.query(`ALTER TABLE "vault_gmail_watchers" ADD COLUMN "smsSender" varchar`);
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" ADD COLUMN "source" varchar NOT NULL DEFAULT ('gmail')`);
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" ADD COLUMN "smsSender" varchar`);
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" ADD COLUMN "smsBody" text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" DROP COLUMN "smsBody"`);
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" DROP COLUMN "smsSender"`);
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" DROP COLUMN "source"`);
    await queryRunner.query(`ALTER TABLE "vault_gmail_watchers" DROP COLUMN "smsSender"`);
    await queryRunner.query(`ALTER TABLE "vault_gmail_watchers" DROP COLUMN "source"`);
  }
}
