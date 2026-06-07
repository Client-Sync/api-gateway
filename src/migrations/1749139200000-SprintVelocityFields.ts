import { MigrationInterface, QueryRunner } from 'typeorm';

export class SprintVelocityFields1749139200000 implements MigrationInterface {
  name = 'SprintVelocityFields1749139200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sprints" ADD COLUMN IF NOT EXISTS "goal" TEXT`,
    );
    await queryRunner.query(
      `ALTER TABLE "sprints" ADD COLUMN IF NOT EXISTS "planned_points" INTEGER NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "sprints" ADD COLUMN IF NOT EXISTS "completed_points" INTEGER NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "sprints" ADD COLUMN IF NOT EXISTS "retrospective" TEXT`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sprints" DROP COLUMN IF EXISTS "retrospective"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sprints" DROP COLUMN IF EXISTS "completed_points"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sprints" DROP COLUMN IF EXISTS "planned_points"`,
    );
    await queryRunner.query(
      `ALTER TABLE "sprints" DROP COLUMN IF EXISTS "goal"`,
    );
  }
}
