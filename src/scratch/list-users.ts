import { AppDataSource } from '../config/data-source.js';
import { User } from '../modules/user/entities/user.entity.js';

async function listUsers() {
  await AppDataSource.initialize();
  const userRepo = AppDataSource.getRepository(User);
  const users = await userRepo.find();
  console.log(
    'Users:',
    users.map((u) => ({ email: u.email, isSuperAdmin: u.isSuperAdmin })),
  );
  await AppDataSource.destroy();
}

listUsers();
