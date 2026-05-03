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
  private subRepo = AppDataSource.getRepository(Subscription);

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
    const priceId =
      plan === SubscriptionPlan.PRO
        ? env.stripe.proPriceId
        : env.stripe.basicPriceId;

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

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        await this.updateSubscriptionFromSession(session);
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        await this.updateSubscriptionFromStripe(subscription);
        break;
      }
    }
  }

  private async updateSubscriptionFromSession(
    session: Stripe.Checkout.Session,
  ) {
    const orgId = session.metadata?.organizationId;
    if (!orgId) return;

    const stripeSubId = session.subscription as string;
    const stripeCustomerId = session.customer as string;

    const stripeSub = await this.stripe.subscriptions.retrieve(stripeSubId);

    await this.subRepo.upsert(
      {
        organizationId: orgId,
        stripeCustomerId,
        stripeSubscriptionId: stripeSubId,
        status: SubscriptionStatus.ACTIVE,
        currentPeriodEnd: new Date(stripeSub.current_period_end * 1000),

        plan:
          stripeSub.items.data[0].price.id === env.stripe.proPriceId
            ? SubscriptionPlan.PRO
            : SubscriptionPlan.BASIC,
      },
      ['organizationId'],
    );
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
