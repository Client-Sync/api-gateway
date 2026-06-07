import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrganizationPolicy1749139500000 implements MigrationInterface {
  name = 'OrganizationPolicy1749139500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "organization_policies" (
        "id"                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "created_at"              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at"              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "deleted_at"              TIMESTAMPTZ,
        "organization_id"         UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
        "require_mfa"             BOOLEAN NOT NULL DEFAULT FALSE,
        "min_password_length"     INT NOT NULL DEFAULT 8,
        "session_timeout_minutes" INT NOT NULL DEFAULT 0,
        "allowed_ip_ranges"       JSONB NOT NULL DEFAULT '[]'
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "organization_policies"`);
  }
}
