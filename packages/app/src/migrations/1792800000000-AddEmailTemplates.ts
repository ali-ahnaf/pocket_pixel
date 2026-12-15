import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds local email templates for Gmail alerts: the `email_templates` table, the
 * listener a pending email was caught by (`pending_gmail_expenses.watcherId`,
 * so a template can be tried at review time), and the "AI fallback" preference.
 * The preference defaults to on, so existing users keep AI parsing for emails
 * no template matches.
 *
 * This runs on users' phones and cannot be un-written there. Never edit it once
 * shipped; add a new migration for any schema change.
 */
export class AddEmailTemplates1792800000000 implements MigrationInterface {
  name = 'AddEmailTemplates1792800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "email_templates" ("createdAt" datetime DEFAULT (datetime('now')), "updatedAt" datetime DEFAULT (datetime('now')), "deletedAt" datetime, "id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "watcherId" varchar NOT NULL, "name" varchar(100) NOT NULL, "body" text NOT NULL, "dateFormat" varchar NOT NULL, "tagId" varchar, "billingDay" integer, "sampleEmail" text, CONSTRAINT "FK_852f7f5b1c08289d94df1b05fb5" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_fe53ce2cc748c8ce0ed4bec2f1e" FOREIGN KEY ("watcherId") REFERENCES "vault_gmail_watchers" ("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_4dd1a06cad182375169c302ed86" FOREIGN KEY ("tagId") REFERENCES "tags" ("id") ON DELETE SET NULL ON UPDATE NO ACTION)`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_email_template_user_watcher" ON "email_templates" ("userId", "watcherId")`);
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" ADD COLUMN "watcherId" varchar`);
    await queryRunner.query(`ALTER TABLE "user_preferences" ADD COLUMN "aiFallbackEnabled" boolean NOT NULL DEFAULT (1)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user_preferences" DROP COLUMN "aiFallbackEnabled"`);
    await queryRunner.query(`ALTER TABLE "pending_gmail_expenses" DROP COLUMN "watcherId"`);
    await queryRunner.query(`DROP INDEX "IDX_email_template_user_watcher"`);
    await queryRunner.query(`DROP TABLE "email_templates"`);
  }
}
