import pg from 'pg';

const connectionString =
  'postgresql://postgres.jqcyohrvltnhzmaedyho:6Ybb2WSxVM5F7BVb@aws-1-ap-southeast-2.pooler.supabase.com:6543/postgres';

async function main() {
  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  try {
    await client.connect();
    console.log('Connected to DB');
    const res = await client.query('SELECT * FROM sprints;');
    console.log(`Total sprints: ${res.rows.length}`);
    console.log(JSON.stringify(res.rows, null, 2));
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

main();
