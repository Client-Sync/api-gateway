import 'reflect-metadata';
import dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { entities } from '../src/modules/entities.js';

dotenv.config();

const AppDataSource = new DataSource({
  type: 'postgres',
  url: `postgresql://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`,
  ssl: { rejectUnauthorized: false },
  entities: entities,
});

async function updatePlan() {
  await AppDataSource.initialize();
  
  const { User } = await import('../src/modules/user/entities/user.entity.js');
  const { OrganizationMember } = await import('../src/modules/organization/entities/organization-member.entity.js');
  const { Subscription, SubscriptionPlan, SubscriptionStatus } = await import('../src/modules/organization/entities/subscription.entity.js');

  const user = await AppDataSource.getRepository(User).findOne({
    where: { email: 'zayed@test.com' }
  });

  if (!user) {
    console.log('User not found');
    await AppDataSource.destroy();
    return;
  }

  const member = await AppDataSource.getRepository(OrganizationMember).findOne({
    where: { userId: user.id }
  });

  if (!member) {
    console.log('Organization membership not found');
    await AppDataSource.destroy();
    return;
  }

  const organizationId = member.organizationId;
  const subRepo = AppDataSource.getRepository(Subscription);
  let sub = await subRepo.findOne({ where: { organizationId } });

  if (!sub) {
    sub = subRepo.create({
      organizationId,
      plan: SubscriptionPlan.BASIC,
      status: SubscriptionStatus.ACTIVE,
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    });
  } else {
    sub.plan = SubscriptionPlan.BASIC;
    sub.status = SubscriptionStatus.ACTIVE;
    sub.currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }

  await subRepo.save(sub);
  console.log(`Plan updated to BASIC for Org: ${organizationId} (User: ${user.email})`);

  await AppDataSource.destroy();
}

updatePlan().catch(console.error);
