import Stripe from 'stripe';
import { env } from '../../../config/env.js';
import { BaseService } from '../../../common/base/base.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import {
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
  SubscriptionCadence,
} from '../entities/subscription.entity.js';
import { BILLING_CONFIG } from '../../../config/billing.config.js';
import {
  getCountryCode,
  isRegionalMarket,
} from '../../../common/utils/geo.utils.js';
import { Request } from 'express';
import { EmailService } from '../../../common/services/email.service.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { OrganizationRepository } from '../repositories/organization.repository.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { ActivityService } from '../../activity/services/activity.service.js';

export class StripeService extends BaseService {
  private stripe: Stripe;
  private activityService = new ActivityService();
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
    req: Request,
    cadence: SubscriptionCadence = SubscriptionCadence.MONTHLY,
  ) {
    // Validate plan and cadence
    if (!Object.values(SubscriptionPlan).includes(plan)) {
      throw new AppError(`Invalid plan: ${plan}`, 400);
    }
    if (!Object.values(SubscriptionCadence).includes(cadence)) {
      throw new AppError(`Invalid cadence: ${cadence}`, 400);
    }

    this.logger.info(
      `Creating checkout session for org: ${organizationId}, plan: ${plan}, cadence: ${cadence}`,
    );

    const countryCode = getCountryCode(req);
    const useRegional = isRegionalMarket(countryCode);

    const priceGroup = useRegional
      ? BILLING_CONFIG.PRICES.REGIONAL_BD
      : BILLING_CONFIG.PRICES.GLOBAL;
    const priceId =
      cadence === SubscriptionCadence.YEARLY
        ? priceGroup.YEARLY.priceId
        : priceGroup.MONTHLY.priceId;

    // Get current member count for initial quantity
    const memberRepo = AppDataSource.getRepository('organization_members');
    const memberCount = await memberRepo.count({ where: { organizationId } });
    const quantity = Math.max(1, memberCount);

    const existingSub = await this.subRepo.findOne({
      where: { organizationId },
    });
    const customerParams = existingSub?.stripeCustomerId
      ? { customer: existingSub.stripeCustomerId }
      : { customer_email: userEmail };

    const session = await this.stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: quantity,
        },
      ],
      mode: 'subscription',
      allow_promotion_codes: true,
      subscription_data: {
        trial_period_days: BILLING_CONFIG.TRIAL_DAYS,
        metadata: {
          organizationId,
          cadence,
          countryCode,
        },
      },
      success_url: `${env.frontendUrl}/dashboard/billing?success=true`,
      cancel_url: `${env.frontendUrl}/dashboard/billing?canceled=true`,
      ...customerParams,
      metadata: {
        organizationId,
        cadence,
        countryCode,
      },
    });

    const clientIp =
      (req.headers['x-forwarded-for'] as string) ||
      req.ip ||
      req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    await this.activityService.log({
      organizationId,
      userId: (req as any).userId,
      action: 'BILLING_CHECKOUT_SESSION_CREATED',
      resourceType: 'BILLING',
      ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
      userAgent,
      metadata: { plan, cadence, quantity, sessionId: session.id },
    });

    return session.url;
  }

  async createPortalSession(organizationId: string) {
    const sub = await this.subRepo.findOne({
      where: { organizationId },
    });

    if (!sub?.stripeCustomerId) {
      throw new AppError(
        'No active subscription found for this organization',
        404,
      );
    }

    const session = await this.stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${env.frontendUrl}/dashboard/billing`,
    });

    return session.url;
  }

  async createConnectAccount(organizationId: string) {
    const orgRepo = new OrganizationRepository();
    const org = await orgRepo.findOrgById(organizationId);
    if (!org) throw new AppError('Organization not found', 404);

    let accountId = org.stripeAccountId;

    if (!accountId) {
      const account = await this.stripe.accounts.create({
        type: 'standard',
      });
      accountId = account.id;
      await AppDataSource.getRepository('organizations').update(
        organizationId,
        {
          stripe_account_id: accountId,
          stripe_connect_status: 'PENDING',
        },
      );
    }

    const accountLink = await this.stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${env.frontendUrl}/dashboard/settings?stripe=refresh`,
      return_url: `${env.frontendUrl}/dashboard/settings?stripe=return`,
      type: 'account_onboarding',
    });

    return accountLink.url;
  }

  async createClientInvoiceCheckout(invoiceId: string, slug: string) {
    const invoice: any = await AppDataSource.getRepository('invoices').findOne({
      where: { id: invoiceId, organization: { slug } },
      relations: ['organization', 'project'],
    });

    if (!invoice) throw new AppError('Invoice not found', 404);
    if (!invoice.organization.stripeAccountId) {
      throw new AppError('Organization is not connected to Stripe', 422);
    }

    const amountInCents = Math.round(Number(invoice.amount) * 100);

    const session = await this.stripe.checkout.sessions.create(
      {
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: {
                name: `Invoice ${invoice.invoiceNumber}`,
                description: `Project: ${invoice.project.name}`,
              },
              unit_amount: amountInCents,
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${env.frontendUrl}/portal/${slug}/project/${invoice.projectId}?invoice_success=true`,
        cancel_url: `${env.frontendUrl}/portal/${slug}/project/${invoice.projectId}?invoice_canceled=true`,
        metadata: {
          invoiceId: invoice.id,
          organizationId: invoice.organizationId,
        },
      },
      {
        stripeAccount: invoice.organization.stripeAccountId,
      },
    );

    invoice.stripeCheckoutSessionId = session.id;
    await AppDataSource.getRepository('invoices').save(invoice);

    return session.url;
  }

  async getSubscription(organizationId: string) {
    const sub = await this.subRepo.findOne({
      where: { organizationId },
    });

    if (!sub) return null;

    const planLimits =
      BILLING_CONFIG.LIMITS[sub.plan] ??
      BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE];

    const trialDaysRemaining =
      sub.status === SubscriptionStatus.TRIALING && sub.currentPeriodEnd
        ? Math.max(
            0,
            Math.ceil(
              (new Date(sub.currentPeriodEnd).getTime() - Date.now()) /
                86400000,
            ),
          )
        : null;

    return {
      ...sub,
      limits: {
        maxMembers: planLimits.MAX_MEMBERS,
        maxProjects: planLimits.MAX_PROJECTS,
        maxStorageMb: planLimits.MAX_STORAGE_MB,
      },
      trialDaysRemaining,
    };
  }

  async getUpcomingInvoice(organizationId: string) {
    const sub = await this.subRepo.findOne({ where: { organizationId } });
    if (!sub?.stripeCustomerId) return null;

    try {
      const upcoming = await this.stripe.invoices.retrieveUpcoming({
        customer: sub.stripeCustomerId,
      });
      return {
        amountDue: upcoming.amount_due / 100,
        currency: upcoming.currency,
        periodEnd: new Date(upcoming.period_end * 1000).toISOString(),
        lines: upcoming.lines.data.map((l) => ({
          description: l.description,
          amount: (l.amount ?? 0) / 100,
          quantity: l.quantity,
        })),
      };
    } catch (err: any) {
      // No upcoming invoice (e.g. cancelled sub) — not an error for the user
      this.logger.warn(
        `No upcoming invoice for org ${organizationId}: ${err.message}`,
      );
      return null;
    }
  }

  getPlanConfig() {
    return {
      global: {
        monthly: BILLING_CONFIG.PRICES.GLOBAL.MONTHLY.amount / 100,
        yearly: BILLING_CONFIG.PRICES.GLOBAL.YEARLY.amount / 100,
      },
      bd: {
        monthly: BILLING_CONFIG.PRICES.REGIONAL_BD.MONTHLY.amount / 100,
        yearly: BILLING_CONFIG.PRICES.REGIONAL_BD.YEARLY.amount / 100,
      },
      trialDays: BILLING_CONFIG.TRIAL_DAYS,
      limits: {
        free: {
          members: BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE].MAX_MEMBERS,
          projects: BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE].MAX_PROJECTS,
          storageMb:
            BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE].MAX_STORAGE_MB,
        },
        basic: {
          members: BILLING_CONFIG.LIMITS[SubscriptionPlan.BASIC].MAX_MEMBERS,
          projects: BILLING_CONFIG.LIMITS[SubscriptionPlan.BASIC].MAX_PROJECTS,
          storageMb:
            BILLING_CONFIG.LIMITS[SubscriptionPlan.BASIC].MAX_STORAGE_MB,
        },
        pro: {
          members: null,
          projects: null,
          storageMb: BILLING_CONFIG.LIMITS[SubscriptionPlan.PRO].MAX_STORAGE_MB,
        },
      },
    };
  }

  async getBillingHistory(organizationId: string) {
    const sub = await this.subRepo.findOne({ where: { organizationId } });
    if (!sub?.stripeCustomerId) {
      return [];
    }

    const invoices = await this.stripe.invoices.list({
      customer: sub.stripeCustomerId,
      limit: 100,
    });

    return invoices.data.map((invoice) => ({
      id: invoice.id,
      amountPaid: invoice.amount_paid / 100,
      currency: invoice.currency,
      status: invoice.status,
      created: new Date(invoice.created * 1000).toISOString(),
      pdfUrl: invoice.invoice_pdf ?? null,
      hostedUrl: invoice.hosted_invoice_url ?? null,
      number: invoice.number,
    }));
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
      throw new AppError(`Webhook Error: ${err.message}`, 400);
    }

    const eventRepo = AppDataSource.getRepository('StripeEvent');
    const existingEvent = await eventRepo.findOne({ where: { id: event.id } });
    if (existingEvent) {
      this.logger.info(
        `Webhook event already processed (idempotent skip): ${event.id}`,
      );
      return;
    }

    this.logger.info(`Received Stripe event: ${event.type}`);

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        this.logger.info(`Processing checkout session: ${session.id}`);
        await this.updateSubscriptionFromSession(session);
        break;
      }
      case 'checkout.session.expired': {
        const session = event.data.object as Stripe.Checkout.Session;
        this.logger.info(`Checkout session expired: ${session.id}`);
        // Log for analytics; no state change needed
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        this.logger.info(`Processing subscription update: ${subscription.id}`);
        await this.updateSubscriptionFromStripe(subscription);
        break;
      }
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        this.logger.info(`Payment succeeded for invoice: ${invoice.id}`);
        await this.handlePaymentSucceeded(invoice);
        break;
      }
      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        this.logger.warn(`Payment failed for invoice: ${invoice.id}`);
        await this.handlePaymentFailure(invoice);
        break;
      }
      case 'customer.subscription.trial_will_end': {
        const subscription = event.data.object as Stripe.Subscription;
        this.logger.info(
          `Trial ending soon for subscription: ${subscription.id}`,
        );
        await this.handleTrialEnding(subscription);
        break;
      }
      default:
        this.logger.info(`Unhandled event type: ${event.type}`);
    }

    await eventRepo.save(eventRepo.create({ id: event.id, type: event.type }));
  }

  private async handlePaymentSucceeded(invoice: Stripe.Invoice) {
    const stripeSubId = invoice.subscription as string;
    if (!stripeSubId) return;

    const sub = await this.subRepo.findOne({
      where: { stripeSubscriptionId: stripeSubId },
    });

    if (!sub) return;

    // Reset PAST_DUE → ACTIVE on successful retry payment
    if (sub.status === SubscriptionStatus.PAST_DUE) {
      sub.status = SubscriptionStatus.ACTIVE;
    }

    // Update period end if available
    const stripeSub = await this.stripe.subscriptions.retrieve(stripeSubId);
    sub.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
    await this.subRepo.save(sub);

    await this.activityService.log({
      organizationId: sub.organizationId,
      action: 'BILLING_PAYMENT_SUCCEEDED',
      resourceType: 'BILLING',
      resourceId: sub.id,
      metadata: {
        invoiceId: invoice.id,
        amount: (invoice.amount_paid ?? 0) / 100,
      },
    });

    // Send receipt email
    const orgRepo = new OrganizationRepository();
    const owner = await orgRepo.findOwner(sub.organizationId);
    if (owner?.user) {
      const emailService = new EmailService();
      await emailService.sendPaymentReceiptEmail(
        owner.user.email,
        (invoice.amount_paid ?? 0) / 100,
        invoice.currency,
        invoice.hosted_invoice_url,
      );
    }
  }

  private async handlePaymentFailure(invoice: Stripe.Invoice) {
    const stripeSubId = invoice.subscription as string;
    if (!stripeSubId) return;

    const sub = await this.subRepo.findOne({
      where: { stripeSubscriptionId: stripeSubId },
    });
    if (sub) {
      sub.status = SubscriptionStatus.PAST_DUE;
      await this.subRepo.save(sub);

      await this.activityService.log({
        organizationId: sub.organizationId,
        action: 'BILLING_PAYMENT_FAILED',
        resourceType: 'BILLING',
        resourceId: sub.id,
        status: 'FAILURE',
        metadata: {
          invoiceId: invoice.id,
          amount: (invoice.amount_due ?? 0) / 100,
        },
      });

      const orgRepo = new OrganizationRepository();
      const owner = await orgRepo.findOwner(sub.organizationId);

      if (owner?.user) {
        const emailService = new EmailService();
        const notificationService = new NotificationService();

        await emailService.sendPaymentFailedEmail(owner.user.email);
        await notificationService.create({
          userId: owner.userId,
          organizationId: sub.organizationId,
          type: NotificationType.SYSTEM,
          message:
            'Your recent payment failed. Please update your billing info to avoid workspace freezing.',
          data: { invoiceId: invoice.id },
        });
      }
    }
  }

  private async handleTrialEnding(stripeSub: Stripe.Subscription) {
    const sub = await this.subRepo.findOne({
      where: { stripeSubscriptionId: stripeSub.id },
    });
    if (sub) {
      const orgRepo = new OrganizationRepository();
      const owner = await orgRepo.findOwner(sub.organizationId);

      if (owner?.user) {
        const emailService = new EmailService();
        await emailService.sendTrialEndingEmail(owner.user.email, 3);
      }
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
    const activePriceIds = new Set([
      env.stripe.globalMonthlyPriceId,
      env.stripe.globalYearlyPriceId,
      env.stripe.bdMonthlyPriceId,
      env.stripe.bdYearlyPriceId,
    ]);
    const priceId = stripeSub.items.data[0].price.id;
    const plan = activePriceIds.has(priceId)
      ? SubscriptionPlan.PRO
      : SubscriptionPlan.BASIC;

    this.logger.info(`Calculated plan: ${plan}`);

    let sub = await this.subRepo.findOne({ where: { organizationId: orgId } });
    const isNew = !sub;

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
    sub.status = stripeSub.status.toUpperCase() as SubscriptionStatus;
    sub.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
    sub.plan = plan;
    sub.cadence =
      (stripeSub.metadata?.cadence as SubscriptionCadence) ||
      SubscriptionCadence.MONTHLY;
    sub.countryCode = stripeSub.metadata?.countryCode || 'US';
    sub.quantity = stripeSub.items.data[0].quantity || 1;

    await this.subRepo.save(sub);
    this.logger.info(`Subscription saved successfully for org: ${orgId}`);

    // Send welcome email for brand new subscriptions
    if (isNew) {
      try {
        const orgRepo = new OrganizationRepository();
        const owner = await orgRepo.findOwner(orgId);
        if (owner?.user) {
          const emailService = new EmailService();
          const trialEnd =
            stripeSub.status === 'trialing'
              ? new Date(stripeSub.current_period_end * 1000)
              : undefined;
          await emailService.sendSubscriptionActivated(
            owner.user.email,
            plan,
            trialEnd,
          );
        }
      } catch (emailErr) {
        this.logger.error('Failed to send welcome email:', emailErr);
      }
    }
  }

  async syncQuantity(organizationId: string) {
    const sub = await this.subRepo.findOne({ where: { organizationId } });
    if (
      !sub?.stripeSubscriptionId ||
      (sub.status !== SubscriptionStatus.ACTIVE &&
        sub.status !== SubscriptionStatus.TRIALING)
    ) {
      return;
    }

    const memberRepo = AppDataSource.getRepository('organization_members');
    const { MemberStatus } =
      await import('../entities/organization-member.entity.js');
    const count = await memberRepo.count({
      where: {
        organizationId,
        status: MemberStatus.ACTIVE,
      },
    });
    const newQuantity = Math.max(1, count);

    // Check 80% usage threshold for members and send warning email if crossed
    const planLimits = BILLING_CONFIG.LIMITS[sub.plan];
    const maxMembers = planLimits?.MAX_MEMBERS ?? 5;
    if (
      maxMembers < 999999 &&
      newQuantity / maxMembers >= BILLING_CONFIG.USAGE_WARNING_THRESHOLD &&
      (sub.quantity ?? 0) / maxMembers < BILLING_CONFIG.USAGE_WARNING_THRESHOLD
    ) {
      try {
        const orgRepo = new OrganizationRepository();
        const owner = await orgRepo.findOwner(organizationId);
        if (owner?.user) {
          const emailService = new EmailService();
          await emailService.sendUsageLimitWarning(
            owner.user.email,
            'members',
            newQuantity,
            maxMembers,
            sub.plan,
          );
        }
      } catch (emailErr) {
        this.logger.error('Failed to send usage warning email:', emailErr);
      }
    }

    if (sub.quantity !== newQuantity) {
      this.logger.info(
        `Syncing quantity for org ${organizationId}: ${sub.quantity} -> ${newQuantity}`,
      );

      const stripeSub = await this.stripe.subscriptions.retrieve(
        sub.stripeSubscriptionId,
      );
      await this.stripe.subscriptions.update(sub.stripeSubscriptionId, {
        items: [
          {
            id: stripeSub.items.data[0].id,
            quantity: newQuantity,
          },
        ],
        proration_behavior: 'create_prorations',
      });

      sub.quantity = newQuantity;
      await this.subRepo.save(sub);
    }
  }

  private async updateSubscriptionFromStripe(stripeSub: Stripe.Subscription) {
    const sub = await this.subRepo.findOne({
      where: { stripeSubscriptionId: stripeSub.id },
    });

    if (sub) {
      const stripePeriodEnd = new Date(stripeSub.current_period_end * 1000);
      if (
        sub.currentPeriodEnd &&
        stripePeriodEnd < sub.currentPeriodEnd &&
        sub.status === SubscriptionStatus.ACTIVE
      ) {
        this.logger.info(
          `Ignored stale out-of-order Stripe webhook event for subscription: ${stripeSub.id}`,
        );
        return;
      }
      const activePriceIds = new Set([
        env.stripe.globalMonthlyPriceId,
        env.stripe.globalYearlyPriceId,
        env.stripe.bdMonthlyPriceId,
        env.stripe.bdYearlyPriceId,
      ]);
      const priceId = stripeSub.items.data[0].price.id;
      const plan = activePriceIds.has(priceId)
        ? SubscriptionPlan.PRO
        : SubscriptionPlan.BASIC;

      // Accurate Stripe → internal status mapping
      const stripeStatus = stripeSub.status;
      let newStatus: SubscriptionStatus;
      if (stripeStatus === 'active') {
        newStatus = SubscriptionStatus.ACTIVE;
      } else if (stripeStatus === 'trialing') {
        newStatus = SubscriptionStatus.TRIALING;
      } else if (stripeStatus === 'past_due' || stripeStatus === 'unpaid') {
        newStatus = SubscriptionStatus.PAST_DUE;
      } else if (stripeStatus === 'paused') {
        newStatus = SubscriptionStatus.PAUSED;
      } else if (
        stripeStatus === 'incomplete' ||
        stripeStatus === 'incomplete_expired'
      ) {
        newStatus = SubscriptionStatus.INCOMPLETE;
      } else {
        // canceled, etc.
        newStatus = SubscriptionStatus.CANCELED;
      }

      const previousCancelAtPeriodEnd = sub.cancelAtPeriodEnd;
      sub.status = newStatus;
      sub.currentPeriodEnd = new Date(stripeSub.current_period_end * 1000);
      sub.plan = plan;
      sub.quantity = stripeSub.items.data[0].quantity || sub.quantity;
      sub.cancelAtPeriodEnd = stripeSub.cancel_at_period_end;

      if (stripeSub.metadata?.cadence) {
        sub.cadence = stripeSub.metadata.cadence as SubscriptionCadence;
      }

      await this.subRepo.save(sub);

      // Send cancellation confirmation when user cancels via portal
      if (!previousCancelAtPeriodEnd && stripeSub.cancel_at_period_end) {
        try {
          const orgRepo = new OrganizationRepository();
          const owner = await orgRepo.findOwner(sub.organizationId);
          if (owner?.user) {
            const emailService = new EmailService();
            const notificationService = new NotificationService();

            await emailService.sendCancellationConfirmation(
              owner.user.email,
              sub.currentPeriodEnd,
            );
            await notificationService.create({
              userId: owner.userId,
              organizationId: sub.organizationId,
              type: NotificationType.SYSTEM,
              message: `Your subscription is scheduled to cancel on ${sub.currentPeriodEnd?.toLocaleDateString()}. You can reactivate from the billing page.`,
              data: { cancelAtPeriodEnd: true },
            });
          }
        } catch (emailErr) {
          this.logger.error('Failed to send cancellation email:', emailErr);
        }
      }
    }
  }

  async cancelSubscription(organizationId: string) {
    const sub = await this.subRepo.findOne({
      where: { organizationId },
    });

    if (sub?.stripeSubscriptionId) {
      try {
        await this.stripe.subscriptions.cancel(sub.stripeSubscriptionId);
        this.logger.info(
          `Canceled Stripe subscription for org: ${organizationId}`,
        );
      } catch (err) {
        this.logger.error(
          `Failed to cancel Stripe subscription for org: ${organizationId}`,
          err,
        );
        // Continue anyway to allow organization deletion
      }
    }
  }
}
