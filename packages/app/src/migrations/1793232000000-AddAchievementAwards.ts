import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the `achievement_awards` table for the XP and level system. XP and level
 * are derived from it. The unique index allows each achievement once per period.
 * Purely additive: no existing table is touched.
 *
 * This runs on users' phones and cannot be un-written there. Never edit it once
 * shipped; add a new migration for any schema change.
 */
export class AddAchievementAwards1793232000000 implements MigrationInterface {
  name = 'AddAchievementAwards1793232000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "achievement_awards" ("createdAt" datetime DEFAULT (datetime('now')), "updatedAt" datetime DEFAULT (datetime('now')), "deletedAt" datetime, "id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "achievementId" varchar(50) NOT NULL, "period" varchar(10) NOT NULL, "xp" integer NOT NULL, CONSTRAINT "FK_9d0027ae6dfab3c68ec3f5facd9" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION)`,
    );
    await queryRunner.query(`CREATE UNIQUE INDEX "IDX_achievement_awards_user_achievement_period" ON "achievement_awards" ("userId", "achievementId", "period")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_achievement_awards_user_achievement_period"`);
    await queryRunner.query(`DROP TABLE "achievement_awards"`);
  }
}
