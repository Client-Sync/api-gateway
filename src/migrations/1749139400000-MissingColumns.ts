import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds all columns that are defined in entities but were never migrated:
 * - notification_preferences table (new)
 * - automation_runs table (new)
 * - notifications.action_url, notifications.expires_at
 * - project_saved_views.is_public, project_saved_views.shared_with
 * - meetings.agenda, meetings.action_items
 */
export class MissingColumns1749139400000 implements MigrationInterface {
  name = 'MissingColumns1749139400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── notification_preferences ─────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "notification_preferences" (
        "id"              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "created_at"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "deleted_at"      TIMESTAMPTZ,
        "user_id"         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        "type"            VARCHAR(50) NOT NULL,
        "in_app"          BOOLEAN NOT NULL DEFAULT TRUE,
        "email"           BOOLEAN NOT NULL DEFAULT TRUE,
        "push"            BOOLEAN NOT NULL DEFAULT FALSE,
        UNIQUE("user_id", "type")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_notif_pref_user ON notification_preferences(user_id)`,
    );

    // ── automation_runs ──────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "automation_runs" (
        "id"              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "created_at"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "deleted_at"      TIMESTAMPTZ,
        "automation_id"   UUID NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
        "task_id"         UUID NOT NULL,
        "trigger_type"    VARCHAR(100) NOT NULL,
        "action_type"     VARCHAR(100) NOT NULL,
        "status"          VARCHAR(20) NOT NULL DEFAULT 'SUCCESS',
        "error"           TEXT,
        "changes_applied" JSONB,
        "organization_id" UUID NOT NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_automation_runs_automation ON automation_runs(automation_id, created_at)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_automation_runs_task ON automation_runs(task_id, created_at)`,
    );

    // ── notifications: new columns ───────────────────────────────────
    await queryRunner.query(
      `ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "action_url" VARCHAR(500)`,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "expires_at" TIMESTAMPTZ`,
    );

    // ── project_saved_views: sharing columns ─────────────────────────
    await queryRunner.query(
      `ALTER TABLE "project_saved_views" ADD COLUMN IF NOT EXISTS "is_public" BOOLEAN NOT NULL DEFAULT FALSE`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_saved_views" ADD COLUMN IF NOT EXISTS "shared_with" JSONB NOT NULL DEFAULT '[]'`,
    );

    // ── meetings: agenda + action_items ──────────────────────────────
    await queryRunner.query(
      `ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "agenda" TEXT`,
    );
    await queryRunner.query(
      `ALTER TABLE "meetings" ADD COLUMN IF NOT EXISTS "action_items" JSONB NOT NULL DEFAULT '[]'`,
    );

    // ── push_subscriptions ───────────────────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "push_subscriptions" (
        "id"         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "deleted_at" TIMESTAMPTZ,
        "user_id"    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        "endpoint"   TEXT NOT NULL UNIQUE,
        "p256dh"     TEXT NOT NULL,
        "auth"       TEXT NOT NULL,
        "user_agent" VARCHAR(200)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "meetings" DROP COLUMN IF EXISTS "action_items"`,
    );
    await queryRunner.query(
      `ALTER TABLE "meetings" DROP COLUMN IF EXISTS "agenda"`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_saved_views" DROP COLUMN IF EXISTS "shared_with"`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_saved_views" DROP COLUMN IF EXISTS "is_public"`,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" DROP COLUMN IF EXISTS "expires_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" DROP COLUMN IF EXISTS "action_url"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "push_subscriptions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "automation_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "notification_preferences"`);
  }
}
