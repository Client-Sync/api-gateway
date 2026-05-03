import { AppDataSource } from '../config/data-source.js';
import { Role } from '../modules/organization/entities/role.entity.js';

async function fixRoles() {
  try {
    await AppDataSource.initialize();
    console.log('Database connected');

    const defaultNames = ['Owner', 'Admin', 'Member', 'Viewer'];

    const result = await AppDataSource.getRepository(Role)
      .createQueryBuilder()
      .update(Role)
      .set({ isSystem: true })
      .where('name IN (:...names)', { names: defaultNames })
      .execute();

    console.log(`Updated ${result.affected} roles to isSystem: true`);
    process.exit(0);
  } catch (err) {
    console.error('Error fixing roles:', err);
    process.exit(1);
  }
}

fixRoles();
