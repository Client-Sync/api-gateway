import bcrypt from 'bcrypt';
import { AppDataSource } from '../../config/data-source.js';
import { User } from '../../modules/user/entities/user.entity.js';
import { Role } from '../../modules/organization/entities/role.entity.js';
import { Plan, StoragePolicy } from '../../modules/organization/entities/plan.entity.js';
import { Logger } from '../logger/logger.js';

export async function seedAdmin() {
  try {
    const userRepo = AppDataSource.getRepository(User);
    const roleRepo = AppDataSource.getRepository(Role);
    const planRepo = AppDataSource.getRepository(Plan);

    // 1. Seed Roles
    const defaultRoles = [
      { name: 'Owner', description: 'Organization Owner - full access to all controls' },
      { name: 'Admin', description: 'Organization Administrator - access to project management and settings' },
      { name: 'Member', description: 'Regular teammate - access to assigned projects and tasks' },
      { name: 'Viewer', description: 'ReadOnly/Viewer access - read-only access to assigned items' },
    ];

    for (const defaultRole of defaultRoles) {
      const existing = await roleRepo.findOne({ where: { name: defaultRole.name } });
      if (!existing) {
        const newRole = roleRepo.create({
          name: defaultRole.name,
          description: defaultRole.description,
          isSystem: true,
        });
        await roleRepo.save(newRole);
        Logger.info(`System role created: ${defaultRole.name}`);
      }
    }

    // 2. Seed Billing Plans
    const defaultPlans = [
      {
        name: 'FREE',
        basePriceCents: 0,
        includedSeats: 5,
        includedProjects: 3,
        maxArchivedProjects: 5,
        includedStorageMb: 1024,
        overageSeatPriceCents: 0,
        overageStorageGbPriceCents: 0,
        storagePolicy: StoragePolicy.BLOCK,
        gracePeriodDays: 7,
        maxOverageCapCents: 0,
        features: [],
      },
      {
        name: 'STARTER',
        basePriceCents: 2900,
        includedSeats: 5,
        includedProjects: 15,
        maxArchivedProjects: 10,
        includedStorageMb: 10240,
        overageSeatPriceCents: 600,
        overageStorageGbPriceCents: 20,
        storagePolicy: StoragePolicy.GRACE,
        gracePeriodDays: 7,
        maxOverageCapCents: 15000,
        features: ['private-projects', 'meetings'],
      },
      {
        name: 'PRO',
        basePriceCents: 9900,
        includedSeats: 15,
        includedProjects: 999999,
        maxArchivedProjects: 999999,
        includedStorageMb: 51200,
        overageSeatPriceCents: 500,
        overageStorageGbPriceCents: 15,
        storagePolicy: StoragePolicy.PAYG,
        gracePeriodDays: 7,
        maxOverageCapCents: 50000,
        features: ['private-projects', 'audit-logs', 'meetings', 'priority-support', 'custom-fields', 'automations'],
      },
      {
        name: 'ENTERPRISE',
        basePriceCents: 50000,
        includedSeats: 100,
        includedProjects: 999999,
        maxArchivedProjects: 999999,
        includedStorageMb: 512000,
        overageSeatPriceCents: 400,
        overageStorageGbPriceCents: 10,
        storagePolicy: StoragePolicy.PAYG,
        gracePeriodDays: 14,
        maxOverageCapCents: 200000,
        features: ['private-projects', 'audit-logs', 'meetings', 'priority-support', 'sso', 'custom-fields', 'automations'],
      },
    ];


    for (const p of defaultPlans) {
      const existing = await planRepo.findOne({ where: { name: p.name } });
      if (!existing) {
        const newPlan = planRepo.create(p);
        await planRepo.save(newPlan);
        Logger.info(`Billing plan seeded: ${p.name}`);
      }
    }

    // 3. Seed Admin
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@client-sync.com';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';

    const existingAdmin = await userRepo.findOne({
      where: { isSuperAdmin: true },
    });

    if (existingAdmin) {
      Logger.info(`Super Admin already exists: ${existingAdmin.email}`);
      return;
    }

    const existingUser = await userRepo.findOne({
      where: { email: adminEmail },
    });

    if (existingUser) {
      existingUser.isSuperAdmin = true;
      await userRepo.save(existingUser);
      Logger.info(`Existing user ${adminEmail} promoted to Super Admin`);
      return;
    }

    const hashedPassword = await bcrypt.hash(adminPassword, 10);

    const newAdmin = userRepo.create({
      name: 'System Admin',
      email: adminEmail,
      password: hashedPassword,
      isSuperAdmin: true,
      isEmailVerified: true,
    });

    await userRepo.save(newAdmin);
    Logger.info(`New Super Admin created: ${adminEmail}`);
    Logger.info(`Default password: ${adminPassword}`);
  } catch (err) {
    Logger.error('Failed to seed default data', err);
  }
}

