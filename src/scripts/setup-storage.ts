import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function checkBuckets() {
  const { data, error } = await supabase.storage.listBuckets();
  if (error) {
    console.error('Error listing buckets:', error);
    return;
  }
  console.log(
    'Existing buckets:',
    data.map((b: { name: string }) => b.name),
  );

  const bucketName = process.env.SUPABASE_STORAGE_BUCKET || 'project-files';
  if (!data.some((b: { name: string }) => b.name === bucketName)) {
    console.log(`Bucket "${bucketName}" not found. Creating it...`);
    const { data: newBucket, error: createError } =
      await supabase.storage.createBucket(bucketName, {
        public: true,
        allowedMimeTypes: [
          'image/*',
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'text/csv',
          'text/plain',
          'application/json',
          'application/zip',
        ],
        fileSizeLimit: 5242880,
      });
    if (createError) {
      console.error('Error creating bucket:', createError);
    } else {
      console.log(`Successfully created bucket "${bucketName}"`);
    }
  } else {
    console.log(`Bucket "${bucketName}" already exists.`);
  }
}

checkBuckets();
