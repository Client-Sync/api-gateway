import { SubscriptionPlan } from '../modules/organization/entities/subscription.entity.js';
import { env } from './env.js';

export const BILLING_CONFIG = {
  PRICES: {
    GLOBAL: {
      [SubscriptionPlan.STARTER]: {
        MONTHLY: {
          amount: 500, // $5.00 in cents
          priceId: env.stripe.prices.global.starter.monthly,
        },
        YEARLY: {
          amount: 4800, // $48.00 in cents (~20% off)
          priceId: env.stripe.prices.global.starter.yearly,
        },
      },
      [SubscriptionPlan.PRO]: {
        MONTHLY: {
          amount: 1000, // $10.00 in cents
          priceId: env.stripe.prices.global.pro.monthly,
        },
        YEARLY: {
          amount: 9600, // $96.00 in cents (~20% off)
          priceId: env.stripe.prices.global.pro.yearly,
        },
      },
      [SubscriptionPlan.ENTERPRISE]: {
        MONTHLY: {
          amount: 2500, // $25.00 in cents
          priceId: env.stripe.prices.global.enterprise.monthly,
        },
        YEARLY: {
          amount: 24000, // $240.00 in cents (~20% off)
          priceId: env.stripe.prices.global.enterprise.yearly,
        },
      },
    },
    REGIONAL_BD: {
      [SubscriptionPlan.STARTER]: {
        MONTHLY: {
          amount: 100, // $1.00 in cents
          priceId: env.stripe.prices.bd.starter.monthly,
        },
        YEARLY: {
          amount: 1000, // $10.00 in cents (~17% off)
          priceId: env.stripe.prices.bd.starter.yearly,
        },
      },
      [SubscriptionPlan.PRO]: {
        MONTHLY: {
          amount: 200, // $2.00 in cents
          priceId: env.stripe.prices.bd.pro.monthly,
        },
        YEARLY: {
          amount: 2000, // $20.00 in cents (~17% off)
          priceId: env.stripe.prices.bd.pro.yearly,
        },
      },
      [SubscriptionPlan.ENTERPRISE]: {
        MONTHLY: {
          amount: 500, // $5.00 in cents
          priceId: env.stripe.prices.bd.enterprise.monthly,
        },
        YEARLY: {
          amount: 5000, // $50.00 in cents (~17% off)
          priceId: env.stripe.prices.bd.enterprise.yearly,
        },
      },
    },
    // Legacy price IDs — mapped to PRO for backward compatibility
    LEGACY: {
      MONTHLY: {
        amount: 1000,
        priceId: env.stripe.globalMonthlyPriceId,
      },
      YEARLY: {
        amount: 9600,
        priceId: env.stripe.globalYearlyPriceId,
      },
    },
    LEGACY_BD: {
      MONTHLY: {
        amount: 200,
        priceId: env.stripe.bdMonthlyPriceId,
      },
      YEARLY: {
        amount: 2000,
        priceId: env.stripe.bdYearlyPriceId,
      },
    },
  },

  // Single source of truth for all plan limits
  LIMITS: {
    [SubscriptionPlan.FREE]: {
      MAX_MEMBERS: 3,
      MAX_PROJECTS: 3,
      MAX_ARCHIVED_PROJECTS: 3,
      MAX_STORAGE_MB: 512, // 500MB
      FEATURES: [] as string[],
    },
    [SubscriptionPlan.STARTER]: {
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

  // Fixed BDT/USD exchange rate for display purposes (not live — avoids API dependency on pricing page)
  BDT_RATE: 120,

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

  // Global STARTER prices
  priceMap.set(
    BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.STARTER].MONTHLY.priceId,
    SubscriptionPlan.STARTER,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.STARTER].YEARLY.priceId,
    SubscriptionPlan.STARTER,
  );

  // Global PRO prices
  priceMap.set(
    BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.PRO].MONTHLY.priceId,
    SubscriptionPlan.PRO,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.PRO].YEARLY.priceId,
    SubscriptionPlan.PRO,
  );

  // Global ENTERPRISE prices
  priceMap.set(
    BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.ENTERPRISE].MONTHLY.priceId,
    SubscriptionPlan.ENTERPRISE,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.ENTERPRISE].YEARLY.priceId,
    SubscriptionPlan.ENTERPRISE,
  );

  // BD STARTER prices
  priceMap.set(
    BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.STARTER].MONTHLY.priceId,
    SubscriptionPlan.STARTER,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.STARTER].YEARLY.priceId,
    SubscriptionPlan.STARTER,
  );

  // BD PRO prices
  priceMap.set(
    BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.PRO].MONTHLY.priceId,
    SubscriptionPlan.PRO,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.PRO].YEARLY.priceId,
    SubscriptionPlan.PRO,
  );

  // BD ENTERPRISE prices
  priceMap.set(
    BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.ENTERPRISE].MONTHLY
      .priceId,
    SubscriptionPlan.ENTERPRISE,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.ENTERPRISE].YEARLY
      .priceId,
    SubscriptionPlan.ENTERPRISE,
  );

  // Legacy price IDs → PRO (for existing subscriptions before multi-tier)
  priceMap.set(
    BILLING_CONFIG.PRICES.LEGACY.MONTHLY.priceId,
    SubscriptionPlan.PRO,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.LEGACY.YEARLY.priceId,
    SubscriptionPlan.PRO,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.LEGACY_BD.MONTHLY.priceId,
    SubscriptionPlan.PRO,
  );
  priceMap.set(
    BILLING_CONFIG.PRICES.LEGACY_BD.YEARLY.priceId,
    SubscriptionPlan.PRO,
  );

  const resolved = priceMap.get(priceId);
  if (!resolved) {
    console.warn(
      `[billing] Unknown Stripe price ID: "${priceId}" — defaulting to STARTER. Check STRIPE_PRICE_* env vars.`,
    );
    return SubscriptionPlan.STARTER;
  }
  return resolved;
}
