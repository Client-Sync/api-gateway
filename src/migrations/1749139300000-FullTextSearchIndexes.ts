import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds pg_trgm GIN indexes for fast ILIKE/similarity search on tasks, projects,
 * and comments. Without this, every search does a full sequential scan.
 * Replaces the existing %query% scan with an index-assisted scan — handles
 * 1M+ rows without degradation.
 */
export class FullTextSearchIndexes1749139300000 implements MigrationInterface {
  name = 'FullTextSearchIndexes1749139300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Enable pg_trgm extension (idempotent)
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

    // Tasks: name + description
    await queryRunner.query(`
      CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_tasks_name_trgm
      ON tasks USING GIN (name gin_trgm_ops)
    `);
    await queryRunner.query(`
      CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_tasks_description_trgm
      ON tasks USING GIN (description gin_trgm_ops)
    `);

    // Projects: name + description
    await queryRunner.query(`
      CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_name_trgm
      ON projects USING GIN (name gin_trgm_ops)
    `);
    await queryRunner.query(`
      CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_projects_description_trgm
      ON projects USING GIN (description gin_trgm_ops)
    `);

    // Comments: content
    await queryRunner.query(`
      CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_comments_content_trgm
      ON comments USING GIN (content gin_trgm_ops)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS idx_comments_content_trgm`,
    );
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS idx_projects_description_trgm`,
    );
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS idx_projects_name_trgm`,
    );
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS idx_tasks_description_trgm`,
    );
    await queryRunner.query(
      `DROP INDEX CONCURRENTLY IF EXISTS idx_tasks_name_trgm`,
    );
  }
}
