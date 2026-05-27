import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { StripeService } from '../services/stripe.service.js';
import {
  SubscriptionCadence,
  SubscriptionPlan,
} from '../entities/subscription.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';

export class StripeController extends BaseController {
  constructor(private readonly service = new StripeService()) {
    super();
  }

  createSession = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { plan, cadence } = req.body;

      if (!plan || !Object.values(SubscriptionPlan).includes(plan)) {
        return next(
          new AppError(
            `Invalid plan. Must be one of: ${Object.values(SubscriptionPlan).join(', ')}`,
            400,
          ),
        );
      }
      if (cadence && !Object.values(SubscriptionCadence).includes(cadence)) {
        return next(
          new AppError(
            `Invalid cadence. Must be one of: ${Object.values(SubscriptionCadence).join(', ')}`,
            400,
          ),
        );
      }

      const url = await this.service.createCheckoutSession(
        req.organizationId!,
        plan,
        req.user!.email,
        req,
        cadence ?? SubscriptionCadence.MONTHLY,
      );
      return this.sendResponse(res, { url }, 'Checkout session created');
    } catch (err) {
      return next(err);
    }
  };

  createPortalSession = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const url = await this.service.createPortalSession(req.organizationId!);
      return this.sendResponse(res, { url }, 'Portal session created');
    } catch (err) {
      return next(err);
    }
  };

  createConnectAccount = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const url = await this.service.createConnectAccount(req.organizationId!);
      return this.sendResponse(res, { url }, 'Connect account session created');
    } catch (err) {
      return next(err);
    }
  };

  createClientInvoiceCheckout = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { invoiceId, slug } = req.params;
      const url = await this.service.createClientInvoiceCheckout(
        invoiceId,
        slug,
      );
      return this.sendResponse(res, { url }, 'Client checkout session created');
    } catch (err) {
      return next(err);
    }
  };

  getSubscription = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { getCountryCode } =
        await import('../../../common/utils/geo.utils.js');
      const result = await this.service.getSubscription(req.organizationId!);
      const detectedCountry = getCountryCode(req);

      const data = result
        ? { ...result, detectedCountry }
        : { detectedCountry };
      return this.sendResponse(res, data, 'Subscription retrieved');
    } catch (err) {
      return next(err);
    }
  };

  getUpcomingInvoice = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const result = await this.service.getUpcomingInvoice(req.organizationId!);
      return this.sendResponse(res, result, 'Upcoming invoice retrieved');
    } catch (err) {
      return next(err);
    }
  };

  getPlans = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = this.service.getPlanConfig();
      return this.sendResponse(res, result, 'Plans retrieved');
    } catch (err) {
      return next(err);
    }
  };

  getBillingHistory = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const result = await this.service.getBillingHistory(req.organizationId!);
      return this.sendResponse(res, result, 'Billing history retrieved');
    } catch (err) {
      return next(err);
    }
  };

  webhook = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sig = req.headers['stripe-signature'] as string;
      await this.service.handleWebhook(req.body, sig);
      return res.status(200).send({ received: true });
    } catch (err) {
      return next(err);
    }
  };
}
