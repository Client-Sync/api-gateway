import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { AppDataSource } from '../../../config/data-source.js';
import { Plan } from '../../organization/entities/plan.entity.js';
import {
  Subscription,
  SubscriptionStatus,
  SubscriptionPlan,
} from '../../organization/entities/subscription.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { env } from '../../../config/env.js';
import Stripe from 'stripe';

export class AdminBillingController extends BaseController {
  private stripe: Stripe;

  constructor() {
    super();
    this.stripe = new Stripe(env.stripe.secretKey, {
      apiVersion: '2024-12-18.acacia' as any,
    });
  }

  listPlans = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const planRepo = AppDataSource.getRepository(Plan);
      const plans = await planRepo.find({ order: { basePriceCents: 'ASC' } });
      return this.sendResponse(res, plans, 'Plans retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  createOrUpdatePlan = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const {
        name,
        basePriceCents,
        includedSeats,
        includedProjects,
        maxArchivedProjects,
        includedStorageMb,
        overageSeatPriceCents,
        overageStorageGbPriceCents,
        storagePolicy,
        gracePeriodDays,
        maxOverageCapCents,
        features,
      } = req.body;

      if (!name) {
        throw new AppError('Plan name is required', 400);
      }

      const planRepo = AppDataSource.getRepository(Plan);
      let plan = await planRepo.findOne({ where: { name } });

      if (plan) {
        // Update
        planRepo.merge(plan, {
          basePriceCents,
          includedSeats,
          includedProjects,
          maxArchivedProjects,
          includedStorageMb,
          overageSeatPriceCents,
          overageStorageGbPriceCents,
          storagePolicy,
          gracePeriodDays,
          maxOverageCapCents,
          features,
        });
        plan = await planRepo.save(plan);
      } else {
        // Create
        plan = planRepo.create({
          name,
          basePriceCents,
          includedSeats,
          includedProjects,
          maxArchivedProjects,
          includedStorageMb,
          overageSeatPriceCents,
          overageStorageGbPriceCents,
          storagePolicy,
          gracePeriodDays,
          maxOverageCapCents,
          features,
        });
        plan = await planRepo.save(plan);
      }

      return this.sendResponse(res, plan, 'Plan configuration updated');
    } catch (err) {
      next(err);
    }
  };

  overrideTenantBilling = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const id = req.params.id as string; // Organization UUID
      const {
        storagePolicyOverride,
        maxOverageCapOverrideCents,
        isGraceExpired,
        isResourceLocked,
        status,
        plan,
      } = req.body;

      const subRepo = AppDataSource.getRepository(Subscription);
      const sub = await subRepo.findOne({ where: { organizationId: id } });

      if (!sub) {
        throw new AppError('Subscription not found for this organization', 404);
      }

      // Update override fields
      if (storagePolicyOverride !== undefined)
        sub.storagePolicyOverride = storagePolicyOverride;
      if (maxOverageCapOverrideCents !== undefined)
        sub.maxOverageCapOverrideCents = maxOverageCapOverrideCents;
      if (isGraceExpired !== undefined) sub.isGraceExpired = isGraceExpired;
      if (isResourceLocked !== undefined)
        sub.isResourceLocked = isResourceLocked;
      if (status !== undefined) sub.status = status;
      if (plan !== undefined) sub.plan = plan;

      const updated = await subRepo.save(sub);
      return this.sendResponse(
        res,
        updated,
        'Organization subscription overrides updated successfully',
      );
    } catch (err) {
      next(err);
    }
  };

  refundInvoice = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id as string; // Stripe Invoice ID or Payment Intent ID
      const { amountCents } = req.body; // Optional partial refund

      const refundParams: Stripe.RefundCreateParams = {};
      if (id.startsWith('pi_')) {
        refundParams.payment_intent = id;
      } else if (id.startsWith('ch_')) {
        refundParams.charge = id as string;
      } else {
        // If it is an invoice ID, we retrieve the invoice to get the charge ID
        const invoiceObj = await this.stripe.invoices.retrieve(id as string);
        if (!(invoiceObj as any).charge) {
          throw new AppError('No charge associated with this invoice', 400);
        }
        refundParams.charge = (invoiceObj as any).charge as string;
      }

      if (amountCents) {
        refundParams.amount = amountCents;
      }

      const refund = await this.stripe.refunds.create(refundParams);
      return this.sendResponse(res, refund, 'Invoice refunded successfully');
    } catch (err) {
      next(err);
    }
  };

  getBillingAnalytics = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const subRepo = AppDataSource.getRepository(Subscription);

      // Load active subscriptions with cadence and quantity for accurate MRR
      const activeSubs = await subRepo
        .createQueryBuilder('sub')
        .select(['sub.plan', 'sub.cadence', 'sub.quantity', 'sub.status'])
        .where('sub.status IN (:...statuses)', {
          statuses: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING],
        })
        .getRawMany();

      const planDistributionRaw = await subRepo
        .createQueryBuilder('sub')
        .select('sub.plan', 'plan')
        .addSelect('COUNT(*)', 'count')
        .groupBy('sub.plan')
        .getRawMany();

      const planRepo = AppDataSource.getRepository(Plan);
      const plans = await planRepo.find();
      const planPriceMap: Record<string, number> = {};
      for (const p of plans) {
        planPriceMap[p.name.toUpperCase()] = p.basePriceCents / 100;
      }

      // MRR = sum of monthly-equivalent revenue per active subscription
      // Yearly subs contribute price/12 per seat per month
      let mrr = 0;
      for (const sub of activeSubs) {
        const planName = (sub.sub_plan || '').toUpperCase();
        const cadence = (sub.sub_cadence || 'MONTHLY').toUpperCase();
        const quantity = parseInt(sub.sub_quantity || '1', 10);
        const basePrice = planPriceMap[planName] ?? 0;
        const monthlyEquivalent =
          cadence === 'YEARLY' ? basePrice / 12 : basePrice;
        mrr += monthlyEquivalent * quantity;
      }

      const analytics = {
        mrr: Math.round(mrr * 100) / 100,
        arr: Math.round(mrr * 12 * 100) / 100,
        distribution: planDistributionRaw.map((entry) => ({
          plan: entry.plan,
          count: parseInt(entry.count || '0', 10),
        })),
        systemTime: new Date().toISOString(),
      };

      return this.sendResponse(
        res,
        analytics,
        'Billing analytics fetched successfully',
      );
    } catch (err) {
      next(err);
    }
  };
}
