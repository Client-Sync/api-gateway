import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { entities } from '../modules/entities.js';
import { env } from './env.js';

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: `postgresql://${encodeURIComponent(env.db.user)}:${encodeURIComponent(env.db.password)}@${env.db.host}:${env.db.port}/${env.db.name}`,
  ssl: env.isProduction
    ? { rejectUnauthorized: true }
    : { rejectUnauthorized: false },
  synchronize: env.isDevelopment ? true : false,
  extra: {
    max: env.isProduction ? 20 : 5,
    min: env.isProduction ? 5 : 1,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    options: '-c statement_timeout=30000',
  },
  entities: entities,
  migrations: [
    env.nodeEnv === 'development'
      ? 'src/migrations/*.ts'
      : 'dist/migrations/*.js',
  ],
});
