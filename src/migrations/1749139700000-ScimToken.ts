import { MigrationInterface, QueryRunner } from 'typeorm';

export class ScimToken1749139700000 implements MigrationInterface {
  name = 'ScimToken1749139700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "scim_tokens" (
        "id"              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "created_at"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "deleted_at"      TIMESTAMPTZ,
        "organization_id" UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        "token_hash"      VARCHAR(64) NOT NULL UNIQUE,
        "last_used_at"    TIMESTAMPTZ,
        "is_active"       BOOLEAN NOT NULL DEFAULT TRUE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_scim_tokens_org ON scim_tokens(organization_id)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "scim_tokens"`);
  }
}
