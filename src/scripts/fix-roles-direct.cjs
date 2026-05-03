const { Client } = require('pg');

async function fix() {
  const client = new Client({
    host: 'aws-1-ap-southeast-2.pooler.supabase.com',
    port: 6543,
    user: 'postgres.jqcyohrvltnhzmaedyho',
    password: '6Ybb2WSxVM5F7BVb',
    database: 'postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    console.log('Connected');
    
    const res = await client.query(`
      UPDATE roles 
      SET is_system = true 
      WHERE name IN ('Owner', 'Admin', 'Member', 'Viewer')
    `);
    
    console.log(`Updated ${res.rowCount} roles`);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

fix();
