import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { env } from './env.js';
import { entities } from '../modules/entities.js';

export const AppDataSource = new DataSource({
  type: 'postgres',

  url: `postgresql://${encodeURIComponent(env.db.user)}:${encodeURIComponent(env.db.password)}@${env.db.host}:${env.db.port}/${env.db.name}`,

  // Fix #4: Use proper SSL — only skip cert verification in development
  ssl: env.isProduction
    ? { rejectUnauthorized: true }
    : { rejectUnauthorized: false },

  // Fix #2: NEVER use synchronize — it can silently drop columns and data.
  // Use migrations exclusively: pnpm run migration:generate / migration:run
  synchronize: false,

  // Connection pool tuning for production scale
  extra: {
    max: env.isProduction ? 20 : 5,
    min: env.isProduction ? 5 : 1,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  },

  entities: entities,

  migrations: [
    env.nodeEnv === 'development'
      ? 'src/migrations/*.ts'
      : 'dist/migrations/*.js',
  ],
});
