import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Removes the keyword-to-tag rules from Gmail watchers and pending items. The
 * feature is gone; the AI now always picks tags. Saved rules are discarded.
 *
 * This runs on users' phones and cannot be un-written there. Never edit it once
 * shipped; add a new migration for any schema change.
 */
export class DropWatcherTagKeywords1792713600000 implements MigrationInterface {
  name = 'DropWatcherTagKeywords1792713600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" DROP COLUMN "tagKeywords"`);
    await queryRunner.query(`ALTER TABLE "vault_gmail_watchers" DROP COLUMN "tagKeywords"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "vault_gmail_watchers" ADD COLUMN "tagKeywords" text`);
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" ADD COLUMN "tagKeywords" text`);
  }
}
