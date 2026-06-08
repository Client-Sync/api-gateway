import 'reflect-metadata';
import readline from 'node:readline';
import { AppDataSource } from '../config/data-source.js';
import { seedAdmin } from '../common/utils/admin-seeder.js';
import { Role } from '../modules/organization/entities/role.entity.js';

const command = process.argv[2];

const askQuestion = (query: string): Promise<string> => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) =>
    rl.question(query, (ans) => {
      rl.close();
      resolve(ans.trim());
    }),
  );
};

async function main() {
  if (!command || command === 'help') {
    printHelp();
    process.exit(0);
  }

  try {
    console.log('🔄 Connecting to the database...');
    await AppDataSource.initialize();
    console.log('✅ Database connected successfully!\n');

    switch (command) {
      case 'status':
        await handleStatus();
        break;
      case 'sync':
        await handleSync();
        break;
      case 'seed':
        await handleSeed();
        break;
      case 'reset':
        await handleReset();
        break;
      default:
        console.error(`❌ Unknown command: "${command}"`);
        printHelp();
        process.exit(1);
    }

    await AppDataSource.destroy();
    process.exit(0);
  } catch (error) {
    console.error('❌ Database manager failed:', error);
    process.exit(1);
  }
}

function printHelp() {
  console.log(`
🛠️  ClientSync Database Manager

Usage:
  tsx src/scripts/db.ts <command>

Commands:
  status   Show current database connection status and table row counts.
  sync     Synchronize database schema with the entity models (no data drop).
  seed     Seed default admin user and default system roles.
  reset    ⚠️ Drop all tables, recreate schema, synchronize structure, and seed default data.
  help     Show this help guide.
`);
}

async function handleStatus() {
  console.log('📊 Database Status & Row Counts:');

  const tablesResult = await AppDataSource.query(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    ORDER BY table_name;
  `);

  if (tablesResult.length === 0) {
    console.log('⚠️ No tables found in the database.');
    return;
  }

  for (const row of tablesResult) {
    const tableName = row.table_name;
    const countResult = await AppDataSource.query(
      `SELECT COUNT(*) as count FROM "${tableName}"`,
    );
    console.log(`  🔹 ${tableName.padEnd(30)} : ${countResult[0].count} rows`);
  }
}

async function handleSync() {
  console.log('🔄 Synchronizing schema structure with models...');
  await AppDataSource.synchronize(false);
  console.log('✅ Schema synchronized successfully!');
}

async function handleSeed() {
  console.log('🌱 Seeding database default data (Admin + System Roles)...');
  await seedAdmin();
  console.log('✅ Seeding completed successfully!');
}

async function handleReset() {
  console.log('⚠️  WARNING: Database Reset Command');

  const delDataAns = await askQuestion(
    '❓ Do you want to delete all transactional data (projects, tasks, sprints, comments, time logs)? (y/N): ',
  );
  const delUsersAns = await askQuestion(
    '❓ Do you want to delete all users, roles, organizations, and subscriptions as well? (y/N): ',
  );

  const deleteData = ['y', 'yes'].includes(delDataAns.toLowerCase());
  const deleteUsers = ['y', 'yes'].includes(delUsersAns.toLowerCase());

  if (!deleteData && !deleteUsers) {
    console.log('❌ Database reset aborted. No actions performed.');
    return;
  }

  if (deleteUsers) {
    console.log(
      '⏳ Starting complete database reset (Wiping all data, users, and structures)...',
    );
    const runner = AppDataSource.createQueryRunner();

    try {
      console.log('🗑️ Dropping existing public schema...');
      await runner.query('DROP SCHEMA IF EXISTS public CASCADE');

      console.log('🏗️ Recreating clean public schema...');
      await runner.query('CREATE SCHEMA public');
      await runner.query('GRANT ALL ON SCHEMA public TO public');
      await runner.query('GRANT ALL ON SCHEMA public TO postgres');

      await runner.release();

      console.log('🛠️ Rebuilding database structure from models...');
      await AppDataSource.synchronize(true);
      console.log('✅ Schema rebuilt successfully!');

      // Seed default data
      await handleSeed();
      console.log('🏆 Database reset and seeding completed successfully!');
    } catch (error) {
      console.error('❌ Failed to reset database:', error);
      await runner.release();
      throw error;
    }
  } else if (deleteData) {
    console.log(
      '⏳ Starting transactional data reset (Preserving users, roles, and organizations)...',
    );
    const runner = AppDataSource.createQueryRunner();

    try {
      // Get all tables in public schema
      const tablesResult = await runner.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_type = 'BASE TABLE';
      `);

      const excluded = [
        'users',
        'roles',
        'user_roles',
        'role_permissions',
        'organizations',
        'organization_members',
        'subscriptions',
      ];

      console.log('🗑️ Wiping transaction tables (cascading)...');
      for (const row of tablesResult) {
        const tableName = row.table_name;
        if (!excluded.includes(tableName)) {
          console.log(`  Truncating: ${tableName}`);
          await runner.query(`TRUNCATE TABLE "${tableName}" CASCADE`);
        }
      }

      await runner.release();
      console.log(
        '🏆 Transactional data wiped successfully! Users, roles, and organizations remain intact.',
      );
    } catch (error) {
      console.error('❌ Failed to reset transactional data:', error);
      await runner.release();
      throw error;
    }
  }
}

main();
