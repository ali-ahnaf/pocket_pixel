import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A template can carry several tags. `tagIds` holds a JSON array of tag ids and
 * is filled from the old single `tagId`. The `tagId` column stays, unused:
 * SQLite cannot drop a column that has a foreign key.
 *
 * This runs on users' phones and cannot be un-written there. Never edit it once
 * shipped; add a new migration for any schema change.
 */
export class AddEmailTemplateTagIds1793145600000 implements MigrationInterface {
  name = 'AddEmailTemplateTagIds1793145600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "email_templates" ADD COLUMN "tagIds" text NOT NULL DEFAULT ('[]')`);
    await queryRunner.query(`UPDATE "email_templates" SET "tagIds" = json_array("tagId") WHERE "tagId" IS NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "email_templates" DROP COLUMN "tagIds"`);
  }
}
