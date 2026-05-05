import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { env } from './env.js';

export const AppDataSource = new DataSource({
  type: 'postgres',

  url: `postgresql://${encodeURIComponent(env.db.user)}:${encodeURIComponent(env.db.password)}@${env.db.host}:${env.db.port}/${env.db.name}`,

  ssl: {
    rejectUnauthorized: false,
  },

  synchronize: env.nodeEnv === 'development',
  // logging: env.nodeEnv === 'development',

  entities: [
    env.nodeEnv === 'development'
      ? 'src/modules/**/entities/*.ts'
      : 'dist/modules/**/entities/*.js',
  ],

  migrations: [
    env.nodeEnv === 'development'
      ? 'src/migrations/*.ts'
      : 'dist/migrations/*.js',
  ],
});
