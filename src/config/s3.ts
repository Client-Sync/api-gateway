import { S3Client } from '@aws-sdk/client-s3';
import { env } from './env.js';

export const s3Client = new S3Client({
  endpoint: env.supabase.s3.endpoint,
  region: env.supabase.s3.region,
  credentials: {
    accessKeyId: env.supabase.s3.accessKeyId,
    secretAccessKey: env.supabase.s3.secretAccessKey,
  },
  forcePathStyle: true,
});
