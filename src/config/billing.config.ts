import { SubscriptionPlan } from '../modules/organization/entities/subscription.entity.js';

export const BILLING_CONFIG = {
  // Launch Special: Hyper-aggressive pricing
  PRICES: {
    GLOBAL: {
      MONTHLY: {
        amount: 199, // $1.99 in cents
        priceId:
          process.env.STRIPE_GLOBAL_MONTHLY_PRICE_ID ||
          'price_placeholder_global_mo',
      },
      YEARLY: {
        amount: 1999, // $19.99 in cents
        priceId:
          process.env.STRIPE_GLOBAL_YEARLY_PRICE_ID ||
          'price_placeholder_global_yr',
      },
    },
    REGIONAL_BD: {
      MONTHLY: {
        amount: 100, // $1.00 (approx 115 BDT) in cents
        priceId:
          process.env.STRIPE_BD_MONTHLY_PRICE_ID || 'price_placeholder_bd_mo',
      },
      YEARLY: {
        amount: 1000, // $10.00 in cents
        priceId:
          process.env.STRIPE_BD_YEARLY_PRICE_ID || 'price_placeholder_bd_yr',
      },
    },
  },

  // Single source of truth for all plan limits
  LIMITS: {
    [SubscriptionPlan.FREE]: {
      MAX_MEMBERS: 5,
      MAX_PROJECTS: 3,
      MAX_ARCHIVED_PROJECTS: 5,
      MAX_STORAGE_MB: 1024, // 1GB
      FEATURES: [] as string[],
    },
    [SubscriptionPlan.BASIC]: {
      MAX_MEMBERS: 10,
      MAX_PROJECTS: 15,
      MAX_ARCHIVED_PROJECTS: 10,
      MAX_STORAGE_MB: 10240, // 10GB
      FEATURES: ['private-projects', 'meetings'] as string[],
    },
    [SubscriptionPlan.PRO]: {
      MAX_MEMBERS: 999999,
      MAX_PROJECTS: 999999,
      MAX_ARCHIVED_PROJECTS: 999999,
      MAX_STORAGE_MB: 51200, // 50GB
      FEATURES: [
        'private-projects',
        'audit-logs',
        'meetings',
        'priority-support',
        'custom-fields',
        'automations',
      ] as string[],
    },
    [SubscriptionPlan.ENTERPRISE]: {
      MAX_MEMBERS: 999999,
      MAX_PROJECTS: 999999,
      MAX_ARCHIVED_PROJECTS: 999999,
      MAX_STORAGE_MB: 512000, // 500GB
      FEATURES: [
        'private-projects',
        'audit-logs',
        'meetings',
        'priority-support',
        'sso',
        'custom-fields',
        'automations',
      ] as string[],
    },
  },

  // Usage warning threshold (send email at this % of limit)
  USAGE_WARNING_THRESHOLD: 0.8,

  // Strategic Defaults
  TRIAL_DAYS: 14,
  GUEST_SEATS_PER_PAID_SEAT: 5,
};
