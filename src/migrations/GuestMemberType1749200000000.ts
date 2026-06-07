import { MigrationInterface, QueryRunner } from 'typeorm';

export class GuestMemberType1749200000000 implements MigrationInterface {
  name = 'GuestMemberType1749200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "organization_members"
        ADD COLUMN IF NOT EXISTS "member_type" VARCHAR(20) NOT NULL DEFAULT 'MEMBER',
        ADD COLUMN IF NOT EXISTS "guest_project_ids" TEXT[] DEFAULT NULL
    `);

    await queryRunner.query(`
      ALTER TABLE "invitations"
        ADD COLUMN IF NOT EXISTS "member_type" VARCHAR(20) NOT NULL DEFAULT 'MEMBER'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "organization_members"
        DROP COLUMN IF EXISTS "member_type",
        DROP COLUMN IF EXISTS "guest_project_ids"
    `);

    await queryRunner.query(`
      ALTER TABLE "invitations"
        DROP COLUMN IF EXISTS "member_type"
    `);
  }
}
