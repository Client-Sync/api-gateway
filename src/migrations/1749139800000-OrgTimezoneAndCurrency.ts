import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrgTimezoneAndCurrency1749139800000 implements MigrationInterface {
  name = 'OrgTimezoneAndCurrency1749139800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "organizations"
        ADD COLUMN IF NOT EXISTS "timezone" VARCHAR(50) NOT NULL DEFAULT 'UTC',
        ADD COLUMN IF NOT EXISTS "currency" VARCHAR(3)  NOT NULL DEFAULT 'USD'
    `);

    // Backfill BD orgs: set Asia/Dhaka timezone and BDT currency
    // based on the country_code stored on their subscription record
    await queryRunner.query(`
      UPDATE "organizations" o
      SET
        "timezone" = 'Asia/Dhaka',
        "currency" = 'BDT'
      FROM "subscriptions" s
      WHERE s.organization_id = o.id
        AND UPPER(s.country_code) = 'BD'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "organizations"
        DROP COLUMN IF EXISTS "timezone",
        DROP COLUMN IF EXISTS "currency"
    `);
  }
}
