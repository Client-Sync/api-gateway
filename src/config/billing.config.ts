import { SubscriptionPlan } from '../modules/organization/entities/subscription.entity.js';
import { env } from './env.js';

export const BILLING_CONFIG = {
  // Fix #5: Per-plan pricing with regional support
  PRICES: {
    GLOBAL: {
      [SubscriptionPlan.BASIC]: {
        MONTHLY: {
          amount: 499, // $4.99 in cents
          priceId: env.stripe.prices.global.basic.monthly,
        },
        YEARLY: {
          amount: 4999, // $49.99 in cents
          priceId: env.stripe.prices.global.basic.yearly,
        },
      },
      [SubscriptionPlan.PRO]: {
        MONTHLY: {
          amount: 999, // $9.99 in cents
          priceId: env.stripe.prices.global.pro.monthly,
        },
        YEARLY: {
          amount: 9999, // $99.99 in cents
          priceId: env.stripe.prices.global.pro.yearly,
        },
      },
    },
    REGIONAL_BD: {
      [SubscriptionPlan.BASIC]: {
        MONTHLY: {
          amount: 100, // $1.00 in cents
          priceId: env.stripe.prices.bd.basic.monthly,
        },
        YEARLY: {
          amount: 1000, // $10.00 in cents
          priceId: env.stripe.prices.bd.basic.yearly,
        },
      },
      [SubscriptionPlan.PRO]: {
        MONTHLY: {
          amount: 199, // $1.99 in cents
          priceId: env.stripe.prices.bd.pro.monthly,
        },
        YEARLY: {
          amount: 1999, // $19.99 in cents
          priceId: env.stripe.prices.bd.pro.yearly,
        },
      },
    },
    // Legacy price IDs — mapped to PRO for backward compatibility
    LEGACY: {
      MONTHLY: {
        amount: 199,
        priceId: env.stripe.globalMonthlyPriceId,
      },
      YEARLY: {
        amount: 1999,
        priceId: env.stripe.globalYearlyPriceId,
      },
    },
    LEGACY_BD: {
      MONTHLY: {
        amount: 100,
        priceId: env.stripe.bdMonthlyPriceId,
      },
      YEARLY: {
        amount: 1000,
        priceId: env.stripe.bdYearlyPriceId,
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

/**
 * Fix #5: Build a comprehensive map of Stripe Price ID → SubscriptionPlan.
 * This replaces the old "if priceId is in this set → PRO, else BASIC" logic
 * that broke multi-tier billing.
 */
export function resolvePlanFromPriceId(priceId: string): SubscriptionPlan {
  const priceMap = new Map<string, SubscriptionPlan>();

  // Global BASIC prices
  priceMap.set(BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.BASIC].MONTHLY.priceId, SubscriptionPlan.BASIC);
  priceMap.set(BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.BASIC].YEARLY.priceId, SubscriptionPlan.BASIC);

  // Global PRO prices
  priceMap.set(BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.PRO].MONTHLY.priceId, SubscriptionPlan.PRO);
  priceMap.set(BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.PRO].YEARLY.priceId, SubscriptionPlan.PRO);

  // BD BASIC prices
  priceMap.set(BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.BASIC].MONTHLY.priceId, SubscriptionPlan.BASIC);
  priceMap.set(BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.BASIC].YEARLY.priceId, SubscriptionPlan.BASIC);

  // BD PRO prices
  priceMap.set(BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.PRO].MONTHLY.priceId, SubscriptionPlan.PRO);
  priceMap.set(BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.PRO].YEARLY.priceId, SubscriptionPlan.PRO);

  // Legacy price IDs → PRO (for existing subscriptions before multi-tier)
  priceMap.set(BILLING_CONFIG.PRICES.LEGACY.MONTHLY.priceId, SubscriptionPlan.PRO);
  priceMap.set(BILLING_CONFIG.PRICES.LEGACY.YEARLY.priceId, SubscriptionPlan.PRO);
  priceMap.set(BILLING_CONFIG.PRICES.LEGACY_BD.MONTHLY.priceId, SubscriptionPlan.PRO);
  priceMap.set(BILLING_CONFIG.PRICES.LEGACY_BD.YEARLY.priceId, SubscriptionPlan.PRO);

  return priceMap.get(priceId) ?? SubscriptionPlan.BASIC;
}
