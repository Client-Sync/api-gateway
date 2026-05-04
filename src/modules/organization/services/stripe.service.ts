import Stripe from 'stripe';
import { env } from '../../../config/env.js';
import { BaseService } from '../../../common/base/base.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import {
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../entities/subscription.entity.js';

export class StripeService extends BaseService {
  private stripe: Stripe;
  private get subRepo() {
    return AppDataSource.getRepository(Subscription);
  }

  constructor() {
    super();
    this.stripe = new Stripe(env.stripe.secretKey, {
      apiVersion: '2024-12-18.acacia' as any,
    });
  }

  async createCheckoutSession(
    organizationId: string,
    plan: SubscriptionPlan,
    userEmail: string,
  ) {
    this.logger.info(
      `Creating checkout session for org: ${organizationId}, plan: ${plan}`,
    );
    let priceId =
      plan === SubscriptionPlan.PRO
        ? env.stripe.proPriceId
        : env.stripe.basicPriceId;

    if (priceId.startsWith('prod_')) {
      const prices = await this.stripe.prices.list({
        product: priceId,
        active: true,
        limit: 1,
      });
      if (prices.data.length > 0) {
        priceId = prices.data[0].id;
      } else {
        throw new Error(`No active price found for product ${priceId}`);
      }
    }

    const session = await this.stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: `${env.frontendUrl}/dashboard/billing?success=true`,
      cancel_url: `${env.frontendUrl}/dashboard/billing?canceled=true`,
      customer_email: userEmail,
      metadata: {
        organizationId,
      },
      subscription_data: {
        metadata: {
          organizationId,
        },
      },
    });

    return session.url;
  }

  async createPortalSession(organizationId: string) {
    const sub = await this.subRepo.findOne({
      where: { organizationId },
    });

    if (!sub?.stripeCustomerId) {
      throw new Error('No active subscription found for this organization');
    }

    const session = await this.stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${env.frontendUrl}/dashboard/billing`,
    });

    return session.url;
  }

  async getSubscription(organizationId: string) {
    return this.subRepo.findOne({
      where: { organizationId },
    });
  }

  async handleWebhook(body: any, signature: string) {
    let event: Stripe.Event;

    try {
      event = this.stripe.webhooks.constructEvent(
        body,
        signature,
        env.stripe.webhookSecret,
      );
    } catch (err: any) {
      this.logger.error(
        `Webhook signature verification failed: ${err.message}`,
      );
      throw new Error(`Webhook Error: ${err.message}`);
    }

    this.logger.info(`Received Stripe event: ${event.type}`);

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        this.logger.info(`Processing checkout session: ${session.id}`);
        await this.updateSubscriptionFromSession(session);
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        this.logger.info(`Processing subscription update: ${subscription.id}`);
        await this.updateSubscriptionFromStripe(subscription);
        break;
      }
      default:
        this.logger.info(`Unhandled event type: ${event.type}`);
    }
  }

  private async updateSubscriptionFromSession(
    session: Stripe.Checkout.Session,
  ) {
    try {
      const orgId =
        session.metadata?.organizationId ||
        (session as any).subscription_data?.metadata?.organizationId ||
        (session as any).payment_intent_data?.metadata?.organizationId ||
        (session as any).customer_details?.metadata?.organizationId ||
        (session as any).customer_metadata?.organizationId;

      if (!orgId) {
        // As a last resort, try to get it from the subscription itself
        const stripeSubId = session.subscription as string;
        if (stripeSubId) {
          this.logger.info(`Checking subscription ${stripeSubId} for metadata`);
          const stripeSub =
            await this.stripe.subscriptions.retrieve(stripeSubId);
          const subOrgId = stripeSub.metadata?.organizationId;
          if (subOrgId) {
            await this.finalizeSubscriptionUpdate(
              subOrgId,
              stripeSub,
              session.customer as string,
            );
            return;
          }
        }
        this.logger.error('No organizationId found in any metadata location');
        return;
      }

      const stripeSubId = session.subscription as string;
      const stripeCustomerId = session.customer as string;

      this.logger.info(
        `Retrieving subscription: ${stripeSubId} for org: ${orgId}`,
      );
      const stripeSub = await this.stripe.subscriptions.retrieve(stripeSubId);

      await this.finalizeSubscriptionUpdate(orgId, stripeSub, stripeCustomerId);
    } catch (error) {
      this.logger.error('Error in updateSubscriptionFromSession:', error);
      throw error;
    }
  }

  private async finalizeSubscriptionUpdate(
    orgId: string,
    stripeSub: Stripe.Subscription,
    stripeCustomerId: string,
  ) {
    const plan =
      stripeSub.items.data[0].price.id === env.stripe.proPriceId ||
      stripeSub.items.data[0].price.product === env.stripe.proPriceId
        ? SubscriptionPlan.PRO
        : SubscriptionPlan.BASIC;

    this.logger.info(`Calculated plan: ${plan}`);

    let sub = await this.subRepo.findOne({ where: { organizationId: orgId } });
    if (!sub) {
      this.logger.info(`Creating new subscription record for org: ${orgId}`);
      sub = this.subRepo.create({ organizationId: orgId });
    } else {
      this.logger.info(
        `Updating existing subscription record for org: ${orgId}`,
      );
    }

    sub.stripeCustomerId = stripeCustomerId;
    sub.stripeSubscriptionId = stripeSub.id;
    sub.status = SubscriptionStatus.ACTIVE;
    sub.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
    sub.plan = plan;

    await this.subRepo.save(sub);
    this.logger.info(`Subscription saved successfully for org: ${orgId}`);
  }

  private async updateSubscriptionFromStripe(stripeSub: Stripe.Subscription) {
    const sub = await this.subRepo.findOne({
      where: { stripeSubscriptionId: stripeSub.id },
    });

    if (sub) {
      sub.status =
        stripeSub.status === 'active'
          ? SubscriptionStatus.ACTIVE
          : SubscriptionStatus.CANCELED;
      sub.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
      await this.subRepo.save(sub);
    }
  }
}
