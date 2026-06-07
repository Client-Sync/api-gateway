import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectPermissionOverrides1749139600000 implements MigrationInterface {
  name = 'ProjectPermissionOverrides1749139600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "project_permission_overrides" (
        "id"                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "created_at"           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at"           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "deleted_at"           TIMESTAMPTZ,
        "project_id"           UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        "member_id"            UUID NOT NULL REFERENCES organization_members(id) ON DELETE CASCADE,
        "organization_id"      UUID NOT NULL,
        "granted_permissions"  JSONB NOT NULL DEFAULT '[]',
        "denied_permissions"   JSONB NOT NULL DEFAULT '[]',
        UNIQUE("member_id", "project_id")
      )
    `);

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_ppo_project ON project_permission_overrides(project_id)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_ppo_member ON project_permission_overrides(member_id)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "project_permission_overrides"`,
    );
  }
}
