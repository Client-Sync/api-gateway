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
        req.organizationId as string,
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

  verifySession = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { sessionId } = req.body;
      if (!sessionId || typeof sessionId !== 'string') {
        return next(new AppError('sessionId is required', 400));
      }
      const result = await this.service.verifyCheckoutSession(
        sessionId,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Session verified');
    } catch (err) {
      return next(err);
    }
  };

  previewProration = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { plan, cadence } = req.query;
      if (!plan || !cadence) {
        return next(
          new AppError('plan and cadence query params are required', 400),
        );
      }
      const result = await this.service.previewProration(
        req.organizationId as string,
        plan as string,
        cadence as string,
      );
      return this.sendResponse(res, result, 'Proration preview calculated');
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
      const url = await this.service.createPortalSession(
        req.organizationId as string,
      );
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
      const url = await this.service.createConnectAccount(
        req.organizationId as string,
      );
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
      const invoiceId = req.params.invoiceId as string;
      const slug = req.params.slug as string;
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
      const result = await this.service.getSubscription(
        req.organizationId as string,
      );
      const detectedCountry = await getCountryCode(req);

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
      const result = await this.service.getUpcomingInvoice(
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Upcoming invoice retrieved');
    } catch (err) {
      return next(err);
    }
  };

  getPlans = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getPlanConfig();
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
      const result = await this.service.getBillingHistory(
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Billing history retrieved');
    } catch (err) {
      return next(err);
    }
  };

  cancelSubscription = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      await this.service.cancelSubscription(req.organizationId as string);
      return this.sendResponse(
        res,
        null,
        'Subscription scheduled for cancellation at period end',
      );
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
