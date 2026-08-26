const { Client } = require('pg');
require('dotenv').config();

const {
  DB_HOST,
  DB_PORT = '5432',
  DB_USER,
  DB_PASSWORD,
  DB_NAME,
} = process.env;

if (!DB_HOST || !DB_USER || !DB_PASSWORD || !DB_NAME) {
  console.error(
    'Missing database env vars (DB_HOST, DB_USER, DB_PASSWORD, DB_NAME). Check your .env.',
  );
  process.exit(1);
}

async function fix() {
  const client = new Client({
    host: DB_HOST,
    port: Number(DB_PORT),
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    ssl: { rejectUnauthorized: false },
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
