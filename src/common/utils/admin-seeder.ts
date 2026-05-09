import bcrypt from 'bcrypt';
import { AppDataSource } from '../../config/data-source.js';
import { User } from '../../modules/user/entities/user.entity.js';
import { Logger } from '../logger/logger.js';

export async function seedAdmin() {
  try {
    const userRepo = AppDataSource.getRepository(User);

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
    Logger.error('Failed to seed Super Admin', err);
  }
}
