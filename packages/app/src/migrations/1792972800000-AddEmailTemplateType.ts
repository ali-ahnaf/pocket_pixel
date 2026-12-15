import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Email templates can log an income as well as an expense. Existing templates
 * default to `expense`, which is what they always did.
 *
 * This runs on users' phones and cannot be un-written there. Never edit it once
 * shipped; add a new migration for any schema change.
 */
export class AddEmailTemplateType1792972800000 implements MigrationInterface {
  name = 'AddEmailTemplateType1792972800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "email_templates" ADD COLUMN "type" varchar NOT NULL DEFAULT ('expense')`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "email_templates" DROP COLUMN "type"`);
  }
}
