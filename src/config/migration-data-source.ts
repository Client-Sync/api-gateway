/**
 * Standalone migration data source for TypeORM CLI.
 *
 * Usage:
 *   pnpm migration:generate src/migrations/MyMigration
 *   pnpm migration:run
 *   pnpm migration:revert
 *
 * This file is separate from app data-source.ts so the CLI can
 * import it without booting the full application.
 */
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { config } from 'dotenv';

// Load .env before anything else
config();

const isProduction = process.env.NODE_ENV === 'production';

export default new DataSource({
  type: 'postgres',
  url: `postgresql://${encodeURIComponent(process.env.DB_USER || 'postgres')}:${encodeURIComponent(process.env.DB_PASSWORD || '')}@${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '5432'}/${process.env.DB_NAME || 'clientsync'}`,

  ssl: isProduction
    ? { rejectUnauthorized: true }
    : { rejectUnauthorized: false },

  synchronize: false,
  logging: true,

  entities: [
    isProduction
      ? 'dist/modules/**/entities/*.js'
      : 'src/modules/**/entities/*.ts',
  ],

  migrations: [
    isProduction
      ? 'dist/migrations/*.js'
      : 'src/migrations/*.ts',
  ],
});
