import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameBasicToStarter1749200000000 implements MigrationInterface {
  name = 'RenameBasicToStarter1749200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "subscriptions_plan_enum" ADD VALUE IF NOT EXISTS 'STARTER'`,
    );
    await queryRunner.query(
      `UPDATE "subscriptions" SET "plan" = 'STARTER' WHERE "plan" = 'BASIC'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "subscriptions" SET "plan" = 'BASIC' WHERE "plan" = 'STARTER'`,
    );
  }
}
