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
import {
  BILLING_CONFIG,
  resolvePlanFromPriceId,
} from '../../../config/billing.config.js';
import {
  getCountryCode,
  isRegionalMarket,
} from '../../../common/utils/geo.utils.js';
import { Request } from 'express';
import { Plan } from '../entities/plan.entity.js';
import { Project } from '../../project/entities/project.entity.js';
import { ProjectFile } from '../../project/entities/project-file.entity.js';
import { OrganizationMember } from '../entities/organization-member.entity.js';
import { StripeEvent } from '../entities/stripe-event.entity.js';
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

    const countryCode = await getCountryCode(req);
    const useRegional = isRegionalMarket(countryCode);

    // Fix #5: Select the correct Stripe Price ID based on plan + region + cadence
    if (plan === SubscriptionPlan.FREE) {
      throw new AppError('Cannot subscribe to Free plan via checkout', 400);
    }

    const regionPrices = useRegional
      ? BILLING_CONFIG.PRICES.REGIONAL_BD
      : BILLING_CONFIG.PRICES.GLOBAL;
    const planPrices = regionPrices[plan];
    if (!planPrices) {
      throw new AppError(`No pricing configured for plan: ${plan}`, 400);
    }
    const priceId =
      cadence === SubscriptionCadence.YEARLY
        ? planPrices.YEARLY.priceId
        : planPrices.MONTHLY.priceId;

    if (!priceId || priceId.startsWith('price_placeholder')) {
      throw new AppError(
        'Stripe is not configured for this plan. Please contact support.',
        503,
      );
    }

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
      billing_address_collection: 'auto',
      subscription_data: {
        trial_period_days: BILLING_CONFIG.TRIAL_DAYS,
        metadata: {
          organizationId,
          cadence,
          countryCode,
        },
      },
      success_url: `${env.frontendUrl}/dashboard/billing?success=true&session_id={CHECKOUT_SESSION_ID}`,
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

  /**
   * Directly verify a completed checkout session with Stripe and sync the subscription.
   * This is the primary mechanism for updating the subscription after checkout —
   * it works in local dev where webhooks can't reach localhost.
   */
  async verifyCheckoutSession(sessionId: string, organizationId: string) {
    this.logger.info(
      `Verifying checkout session: ${sessionId} for org: ${organizationId}`,
    );

    const session = await this.stripe.checkout.sessions.retrieve(sessionId);

    // Validate the session belongs to this organization
    if (session.metadata?.organizationId !== organizationId) {
      throw new AppError('Session does not belong to this organization', 403);
    }

    if (session.status !== 'complete') {
      this.logger.info(
        `Session ${sessionId} is not yet complete (status: ${session.status})`,
      );
      return { verified: false, status: session.status };
    }

    const stripeSubId = (session as any).subscription as string;
    if (!stripeSubId) {
      throw new AppError('No subscription found in checkout session', 422);
    }

    const stripeSub = await this.stripe.subscriptions.retrieve(stripeSubId);
    const stripeCustomerId = session.customer as string;

    await this.finalizeSubscriptionUpdate(
      organizationId,
      stripeSub,
      stripeCustomerId,
    );

    this.logger.info(
      `Successfully verified and synced subscription for org: ${organizationId}`,
    );

    // Return the updated subscription data
    const result = await this.getSubscription(organizationId);
    return { verified: true, subscription: result };
  }

  /** Preview what the user will be charged when upgrading mid-cycle */
  async previewProration(
    organizationId: string,
    newPlan: string,
    cadence: string,
  ) {
    const sub = await this.subRepo.findOne({ where: { organizationId } });
    if (!sub?.stripeSubscriptionId || !sub.stripeCustomerId) {
      throw new AppError('No active subscription found', 404);
    }

    const subscription = await this.stripe.subscriptions.retrieve(
      sub.stripeSubscriptionId,
    );
    const currentItem = subscription.items.data[0];

    const { BILLING_CONFIG, resolvePlanFromPriceId } =
      await import('../../../config/billing.config.js');
    const { SubscriptionPlan, SubscriptionCadence } =
      await import('../entities/subscription.entity.js');

    const { getCountryCode, isRegionalMarket } =
      await import('../../../common/utils/geo.utils.js');

    const countryCode = sub.countryCode || 'US';
    const useRegional = isRegionalMarket(countryCode);
    const regionPrices = useRegional
      ? BILLING_CONFIG.PRICES.REGIONAL_BD
      : BILLING_CONFIG.PRICES.GLOBAL;

    const planPrices = (regionPrices as any)[newPlan];
    if (!planPrices) throw new AppError(`Invalid plan: ${newPlan}`, 400);

    const priceId =
      cadence === 'YEARLY'
        ? planPrices.YEARLY.priceId
        : planPrices.MONTHLY.priceId;

    if (!priceId || priceId.startsWith('price_placeholder')) {
      throw new AppError(
        'Stripe is not configured for this plan. Please contact support.',
        503,
      );
    }

    const prorationDate = Math.floor(Date.now() / 1000);

    const invoice = await this.stripe.invoices.createPreview({
      customer: sub.stripeCustomerId,
      subscription: sub.stripeSubscriptionId,
      subscription_details: {
        items: [
          {
            id: currentItem.id,
            price: priceId,
          },
        ],
        proration_date: prorationDate,
      },
    });

    return {
      amountDueCents: invoice.amount_due,
      currency: invoice.currency,
      lines: invoice.lines.data.map(
        (l: { description: string | null; amount: number }) => ({
          description: l.description,
          amountCents: l.amount,
        }),
      ),
    };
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
      try {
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
      } catch (err: any) {
        if (err?.message?.includes('signed up for Connect')) {
          throw new AppError(
            'Stripe Connect is not enabled on your Stripe account. Please sign up for Connect at https://dashboard.stripe.com/connect in your Stripe Dashboard to enable this feature.',
            400,
          );
        }
        throw err;
      }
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
      relations: {
        organization: true,
        project: true,
      } as any,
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
        payment_intent_data: {
          application_fee_amount: Math.round(amountInCents * 0.015), // 1.5% platform fee split
        },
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

    // Load Plan to fetch current configuration
    const planRepo = AppDataSource.getRepository(Plan);
    let planDetails = await planRepo.findOne({ where: { name: sub.plan } });
    if (!planDetails) {
      planDetails = await planRepo.findOne({ where: { name: 'FREE' } });
    }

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

    // Sum storage bytes
    const fileRepo = AppDataSource.getRepository(ProjectFile);
    const storageResult = await fileRepo
      .createQueryBuilder('file')
      .select('SUM(file.size)', 'totalBytes')
      .where('file.organizationId = :organizationId', { organizationId })
      .getRawOne();
    const storageBytesUsed = parseInt(storageResult?.totalBytes || '0', 10);

    const quotaMb = planDetails?.includedStorageMb ?? 1024;
    const policy =
      sub.storagePolicyOverride || planDetails?.storagePolicy || 'BLOCK';

    return {
      ...sub,
      limits: {
        maxMembers: planDetails?.includedSeats ?? 5,
        maxProjects: planDetails?.includedProjects ?? 3,
        maxStorageMb: quotaMb,
      },
      storageBytesUsed,
      storagePolicy: policy,
      trialDaysRemaining,
    };
  }

  async getUpcomingInvoice(organizationId: string) {
    const sub = await this.subRepo.findOne({ where: { organizationId } });
    if (!sub?.stripeCustomerId || !sub?.stripeSubscriptionId) return null;

    try {
      const upcoming = await (this.stripe.invoices as any).retrieveUpcoming({
        customer: sub.stripeCustomerId,
        subscription: sub.stripeSubscriptionId,
      });
      return {
        amountDue: upcoming.amount_due / 100,
        currency: upcoming.currency,
        periodEnd: new Date(upcoming.period_end * 1000).toISOString(),
        lines: upcoming.lines.data.map((l: any) => ({
          description: l.description,
          amount: (l.amount ?? 0) / 100,
          quantity: l.quantity,
        })),
      };
    } catch (err: any) {
      // Expected when trialing with no payment method — not a real error
      this.logger.debug(
        `No upcoming invoice for org ${organizationId}: ${err.message}`,
      );
      return null;
    }
  }

  async getPlanConfig() {
    const planRepo = AppDataSource.getRepository(Plan);
    const plans = await planRepo.find({ order: { basePriceCents: 'ASC' } });

    return {
      plans,
      global: {
        starterMonthly:
          BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.STARTER].MONTHLY
            .amount / 100,
        starterYearly:
          BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.STARTER].YEARLY.amount /
          100,
        monthly:
          BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.PRO].MONTHLY.amount /
          100,
        yearly:
          BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.PRO].YEARLY.amount /
          100,
        enterpriseMonthly:
          BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.ENTERPRISE].MONTHLY
            .amount / 100,
        enterpriseYearly:
          BILLING_CONFIG.PRICES.GLOBAL[SubscriptionPlan.ENTERPRISE].YEARLY
            .amount / 100,
      },
      bd: {
        starterMonthly:
          BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.STARTER].MONTHLY
            .amount / 100,
        starterYearly:
          BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.STARTER].YEARLY
            .amount / 100,
        monthly:
          BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.PRO].MONTHLY
            .amount / 100,
        yearly:
          BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.PRO].YEARLY
            .amount / 100,
        enterpriseMonthly:
          BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.ENTERPRISE].MONTHLY
            .amount / 100,
        enterpriseYearly:
          BILLING_CONFIG.PRICES.REGIONAL_BD[SubscriptionPlan.ENTERPRISE].YEARLY
            .amount / 100,
      },
      trialDays: BILLING_CONFIG.TRIAL_DAYS,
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

    const eventRepo = AppDataSource.getRepository(StripeEvent);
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
        this.logger.info(
          `Processing checkout session: ${session.id} (mode: ${session.mode})`,
        );
        if (session.mode === 'subscription') {
          await this.updateSubscriptionFromSession(session);
        } else {
          this.logger.info(
            `Skipping non-subscription checkout session: ${session.id}`,
          );
        }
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
    const stripeSubId = (invoice as any).subscription as string;
    if (!stripeSubId) return;

    const sub = await this.subRepo.findOne({
      where: { stripeSubscriptionId: stripeSubId },
    });

    if (!sub) return;

    // Reset PAST_DUE → ACTIVE on successful retry payment
    if (sub.status === SubscriptionStatus.PAST_DUE) {
      sub.status = SubscriptionStatus.ACTIVE;
    }
    sub.dunningCount = 0;
    sub.isResourceLocked = false;

    // Update period end if available
    const stripeSub = await this.stripe.subscriptions.retrieve(stripeSubId);
    sub.currentPeriodEnd = new Date(
      (stripeSub as any).current_period_end * 1000,
    );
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

    // Send receipt email (include BDT equivalent for BD orgs)
    const orgRepo = new OrganizationRepository();
    const owner = await orgRepo.findOwner(sub.organizationId);
    if (owner?.user) {
      const emailService = new EmailService();
      const org = (await AppDataSource.getRepository('organizations').findOne({
        where: { id: sub.organizationId },
      })) as any;
      const usdAmount = (invoice.amount_paid ?? 0) / 100;
      const bdtEquivalent = org?.currency === 'BDT' ? usdAmount * 120 : null;
      await emailService.sendPaymentReceiptEmail(
        owner.user.email,
        usdAmount,
        invoice.currency,
        invoice.hosted_invoice_url,
        bdtEquivalent,
      );
    }
  }

  private async handlePaymentFailure(invoice: Stripe.Invoice) {
    const stripeSubId = (invoice as any).subscription as string;
    if (!stripeSubId) return;

    const sub = await this.subRepo.findOne({
      where: { stripeSubscriptionId: stripeSubId },
    });
    if (sub) {
      sub.status = SubscriptionStatus.PAST_DUE;
      sub.dunningCount = (sub.dunningCount ?? 0) + 1;

      // If payment fails 3 or more times, trigger resource lock (freeze workspace)
      if (sub.dunningCount >= 3) {
        sub.isResourceLocked = true;
      }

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
          dunningCount: sub.dunningCount,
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
          message: sub.isResourceLocked
            ? 'Your workspace is frozen due to multiple failed payments. Please update your payment method to restore access.'
            : 'Your recent payment failed. Please update your billing info to avoid workspace freezing.',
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
        const stripeSubId = (session as any).subscription as string;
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

      const stripeSubId = (session as any).subscription as string;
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
    // Fix #5: Use deterministic price-to-plan mapping instead of a set-based guess
    const priceId = stripeSub.items.data[0].price.id;
    const plan = resolvePlanFromPriceId(priceId);

    this.logger.info(`Resolved plan from price ${priceId}: ${plan}`);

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
    sub.currentPeriodEnd = new Date(
      (stripeSub as any).current_period_end * 1000,
    );
    sub.plan = plan;
    sub.cadence =
      (stripeSub.metadata?.cadence as SubscriptionCadence) ||
      SubscriptionCadence.MONTHLY;
    sub.countryCode = stripeSub.metadata?.countryCode || 'US';
    sub.quantity = stripeSub.items.data[0].quantity || 1;

    await this.subRepo.save(sub);
    this.logger.info(`Subscription saved successfully for org: ${orgId}`);

    await this.enforcePlanLimits(orgId, plan, sub);

    // Send welcome email for brand new subscriptions
    if (isNew) {
      try {
        const orgRepo = new OrganizationRepository();
        const owner = await orgRepo.findOwner(orgId);
        if (owner?.user) {
          const emailService = new EmailService();
          const trialEnd =
            stripeSub.status === 'trialing'
              ? new Date((stripeSub as any).current_period_end * 1000)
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

  private async enforcePlanLimits(
    orgId: string,
    plan: string,
    sub: Subscription,
  ) {
    try {
      const planRepo = AppDataSource.getRepository(Plan);
      const planDetails = await planRepo.findOne({ where: { name: plan } });
      if (!planDetails) return;

      const maxProjects = planDetails.includedProjects;
      const maxSeats = planDetails.includedSeats;

      const projectRepo = AppDataSource.getRepository(Project);
      const activeProjects = await projectRepo.find({
        where: { organizationId: orgId, isArchived: false },
        order: { createdAt: 'ASC' },
      });

      if (activeProjects.length > maxProjects) {
        this.logger.info(
          `Organization ${orgId} over project limit (${activeProjects.length}/${maxProjects}). Archiving excess.`,
        );
        const excessProjects = activeProjects.slice(maxProjects);
        for (const proj of excessProjects) {
          proj.isArchived = true;
          proj.archivedAt = new Date();
          await projectRepo.save(proj);
        }
      }

      const memberRepo = AppDataSource.getRepository(OrganizationMember);
      const activeMembersCount = await memberRepo.count({
        where: { organizationId: orgId },
      });

      sub.isResourceLocked = activeMembersCount > maxSeats;
      await this.subRepo.save(sub);

      if (sub.isResourceLocked) {
        this.logger.info(
          `Organization ${orgId} resource locked. Seats: ${activeMembersCount}/${maxSeats}`,
        );
      }
    } catch (limitErr) {
      this.logger.error('Failed to enforce plan limits:', limitErr);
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
      const stripePeriodEnd = new Date(
        (stripeSub as any).current_period_end * 1000,
      );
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
      // Fix #5: Use deterministic price-to-plan mapping
      const priceId = stripeSub.items.data[0].price.id;
      const plan = resolvePlanFromPriceId(priceId);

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
      sub.currentPeriodEnd = new Date(
        (stripeSub as any).current_period_end * 1000,
      );
      sub.plan = plan;
      sub.quantity = stripeSub.items.data[0].quantity || sub.quantity;
      sub.cancelAtPeriodEnd = stripeSub.cancel_at_period_end;

      if (stripeSub.metadata?.cadence) {
        sub.cadence = stripeSub.metadata.cadence as SubscriptionCadence;
      }

      await this.subRepo.save(sub);

      // Enforce project/seat limits whenever plan changes (e.g. downgrade via portal)
      if (
        newStatus === SubscriptionStatus.ACTIVE ||
        newStatus === SubscriptionStatus.TRIALING
      ) {
        await this.enforcePlanLimits(sub.organizationId, plan, sub);
      }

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
        // Fix #17: Cancel at period end — user keeps access until billing cycle ends
        await this.stripe.subscriptions.update(sub.stripeSubscriptionId, {
          cancel_at_period_end: true,
        });
        sub.cancelAtPeriodEnd = true;
        await this.subRepo.save(sub);
        this.logger.info(
          `Scheduled cancellation at period end for org: ${organizationId}`,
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

  /**
   * Fix #17: Force-cancel (immediate) — only for org deletion or admin override
   */
  async forceCancel(organizationId: string) {
    const sub = await this.subRepo.findOne({
      where: { organizationId },
    });

    if (sub?.stripeSubscriptionId) {
      try {
        await this.stripe.subscriptions.cancel(sub.stripeSubscriptionId);
        this.logger.info(
          `Force-canceled Stripe subscription for org: ${organizationId}`,
        );
      } catch (err) {
        this.logger.error(
          `Failed to force-cancel Stripe subscription for org: ${organizationId}`,
          err,
        );
      }
    }
  }
}
