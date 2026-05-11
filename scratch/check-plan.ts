import 'reflect-metadata';
import { AppDataSource } from '../src/config/data-source.js';
import { User } from '../src/modules/user/entities/user.entity.js';
import { Subscription } from '../src/modules/organization/entities/subscription.entity.js';
import { OrganizationMember } from '../src/modules/organization/entities/organization-member.entity.js';

async function check() {
  await AppDataSource.initialize();
  const user = await AppDataSource.getRepository(User).findOne({
    where: { email: 'zayed@test.com' },
    relations: ['memberships']
  });

  if (!user) {
    console.log('User not found');
    return;
  }

  console.log(`User: ${user.name} (${user.id})`);
  
  for (const member of user.memberships) {
    const sub = await AppDataSource.getRepository(Subscription).findOne({
      where: { organizationId: member.organizationId }
    });
    console.log(`Org ID: ${member.organizationId}, Plan: ${sub?.plan || 'FREE'}`);
  }

  await AppDataSource.destroy();
}

check().catch(console.error);
