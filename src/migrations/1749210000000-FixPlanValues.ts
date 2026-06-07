import { MigrationInterface, QueryRunner } from 'typeorm';

export class FixPlanValues1749210000000 implements MigrationInterface {
  name = 'FixPlanValues1749210000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "plans" SET
        "included_seats" = 3,
        "included_storage_mb" = 512,
        "max_archived_projects" = 3
      WHERE "name" = 'FREE'
    `);

    await queryRunner.query(`
      UPDATE "plans" SET
        "base_price_cents" = 500,
        "included_seats" = 10
      WHERE "name" = 'STARTER'
    `);

    await queryRunner.query(`
      UPDATE "plans" SET
        "base_price_cents" = 1000,
        "included_seats" = 999999,
        "max_archived_projects" = 999999
      WHERE "name" = 'PRO'
    `);

    await queryRunner.query(`
      UPDATE "plans" SET
        "base_price_cents" = 2500,
        "included_seats" = 999999,
        "max_archived_projects" = 999999
      WHERE "name" = 'ENTERPRISE'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "plans" SET "included_seats" = 5, "included_storage_mb" = 1024, "max_archived_projects" = 5 WHERE "name" = 'FREE'`,
    );
    await queryRunner.query(
      `UPDATE "plans" SET "base_price_cents" = 2900, "included_seats" = 5 WHERE "name" = 'STARTER'`,
    );
    await queryRunner.query(
      `UPDATE "plans" SET "base_price_cents" = 9900, "included_seats" = 15, "max_archived_projects" = 999999 WHERE "name" = 'PRO'`,
    );
    await queryRunner.query(
      `UPDATE "plans" SET "base_price_cents" = 50000, "included_seats" = 100, "max_archived_projects" = 999999 WHERE "name" = 'ENTERPRISE'`,
    );
  }
}
