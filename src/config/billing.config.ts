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

  // Dual-Constraint Resource Limits
  LIMITS: {
    [SubscriptionPlan.FREE]: {
      MAX_MEMBERS: 5,
      MAX_PROJECTS: 3,
      MAX_STORAGE_MB: 1024, // 1GB
    },
    [SubscriptionPlan.PRO]: {
      MAX_MEMBERS: Infinity,
      MAX_PROJECTS: Infinity,
      MAX_STORAGE_MB: 51200, // 50GB
    },
  },

  // Strategic Defaults
  TRIAL_DAYS: 14,
  GUEST_SEATS_PER_PAID_SEAT: 5,
};
