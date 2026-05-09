import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { env } from './env.js';
import { entities } from '../modules/entities.js';

export const AppDataSource = new DataSource({
  type: 'postgres',

  url: `postgresql://${encodeURIComponent(env.db.user)}:${encodeURIComponent(env.db.password)}@${env.db.host}:${env.db.port}/${env.db.name}`,

  ssl: {
    rejectUnauthorized: false,
  },

  synchronize: env.nodeEnv === 'development',

  entities: entities,

  migrations: [
    env.nodeEnv === 'development'
      ? 'src/migrations/*.ts'
      : 'dist/migrations/*.js',
  ],
});
