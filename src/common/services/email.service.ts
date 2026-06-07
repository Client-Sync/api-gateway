import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { Logger } from '../logger/logger.js';
import handlebars from 'handlebars';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class EmailService {
  private transporter: nodemailer.Transporter;
  private logger = Logger;
  private templatesDir = path.join(__dirname, '../templates');

  constructor() {
    if (env.smtp.host && env.smtp.user && env.smtp.password) {
      this.transporter = nodemailer.createTransport({
        host: env.smtp.host,
        port: env.smtp.port,
        secure: env.smtp.port === 465,
        auth: {
          user: env.smtp.user,
          pass: env.smtp.password,
        },
      });
      this.logger.info(
        `Email service initialized with SMTP host: ${env.smtp.host}`,
      );
    } else {
      this.logger.warn(
        'SMTP credentials not found. Using console logging for emails.',
      );
      this.transporter = nodemailer.createTransport({
        streamTransport: true,
        newline: 'unix',
      });
    }
  }

  private async renderTemplate(templateName: string, context: any) {
    try {
      const layoutPath = path.join(this.templatesDir, 'layout.hbs');
      const templatePath = path.join(this.templatesDir, `${templateName}.hbs`);

      const [layoutSource, templateSource] = await Promise.all([
        fs.readFile(layoutPath, 'utf8'),
        fs.readFile(templatePath, 'utf8'),
      ]);

      const layout = handlebars.compile(layoutSource);
      const template = handlebars.compile(templateSource);

      const body = template({
        ...context,
        frontendUrl: env.frontendUrl,
        year: new Date().getFullYear(),
      });

      return layout({
        body,
        frontendUrl: env.frontendUrl,
        year: new Date().getFullYear(),
        ...context,
      });
    } catch (error) {
      this.logger.error(
        `Failed to render email template: ${templateName}`,
        error,
      );
      throw new Error('Template rendering failed');
    }
  }

  async sendVerificationEmail(email: string, otp: string) {
    try {
      const html = await this.renderTemplate('verification', { otp });
      const mailOptions = {
        from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
        to: email,
        subject: 'Verify your ClientSync account',
        text: `Your verification code is: ${otp}. It expires in 15 minutes.`,
        html,
      };

      await this.transporter.sendMail(mailOptions);
      this.logger.info(`Verification email sent to ${email}`);
      if (!env.smtp.host) {
        this.logger.info(`[MOCK EMAIL] To: ${email} | OTP: ${otp}`);
      }
    } catch (error) {
      this.logger.error(`Failed to send verification email to ${email}`, error);
      this.logger.info(`[FALLBACK OTP] To: ${email} | OTP: ${otp}`);
    }
  }

  async sendPasswordResetEmail(email: string, token: string) {
    const resetUrl = `${env.frontendUrl}/auth/reset-password?token=${token}`;

    try {
      const html = await this.renderTemplate('password-reset', { resetUrl });
      const mailOptions = {
        from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
        to: email,
        subject: 'Reset your ClientSync password',
        text: `You requested a password reset. Please click the following link to reset your password: ${resetUrl}`,
        html,
      };

      await this.transporter.sendMail(mailOptions);
      this.logger.info(`Password reset email sent to ${email}`);
      if (!env.smtp.host) {
        this.logger.info(`[MOCK EMAIL] To: ${email} | Reset Token: ${token}`);
        this.logger.info(`[MOCK LINK] ${resetUrl}`);
      }
    } catch (error) {
      this.logger.error(
        `Failed to send password reset email to ${email}`,
        error,
      );
      throw new Error('Failed to send email');
    }
  }

  async sendTaskAssignedEmail(
    email: string,
    userName: string,
    taskName: string,
    projectName: string,
  ) {
    try {
      const html = await this.renderTemplate('task-assigned', {
        userName,
        taskName,
        projectName,
      });
      const mailOptions = {
        from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
        to: email,
        subject: `New Task Assigned: ${taskName}`,
        html,
      };

      await this.transporter.sendMail(mailOptions);
      this.logger.info(`Task assignment email sent to ${email}`);
    } catch (error) {
      this.logger.error(
        `Failed to send task assignment email to ${email}`,
        error,
      );
    }
  }

  async sendInvitationEmail(
    email: string,
    role: string,
    inviteUrl: string,
    userName?: string,
  ) {
    try {
      const html = await this.renderTemplate('invitation', {
        role,
        inviteUrl,
        userName,
      });
      const mailOptions = {
        from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
        to: email,
        subject: `You have been invited to join a team on ClientSync`,
        html,
      };

      await this.transporter.sendMail(mailOptions);
      this.logger.info(`Invitation email sent to ${email}`);
      if (!env.smtp.host) {
        this.logger.info(
          `[MOCK EMAIL] To: ${email} | Role: ${role} | URL: ${inviteUrl}`,
        );
      }
    } catch (error) {
      this.logger.error(`Failed to send invitation email to ${email}`, error);
    }
  }

  async sendResendInvitationEmail(
    email: string,
    role: string,
    inviteUrl: string,
    userName?: string,
  ) {
    try {
      const html = await this.renderTemplate('invitation-reminder', {
        role,
        inviteUrl,
        userName,
      });
      const mailOptions = {
        from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
        to: email,
        subject: `Reminder: Join your team on ClientSync`,
        html,
      };

      await this.transporter.sendMail(mailOptions);
      this.logger.info(`Resend invitation email sent to ${email}`);
      if (!env.smtp.host) {
        this.logger.info(
          `[MOCK EMAIL RESEND] To: ${email} | Role: ${role} | URL: ${inviteUrl}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to send resend invitation email to ${email}`,
        error,
      );
    }
  }

  async sendBillingNotification(
    email: string,
    subject: string,
    title: string,
    message: string,
    buttonText?: string,
    buttonUrl?: string,
  ) {
    try {
      const html = await this.renderTemplate('billing-notification', {
        title,
        message,
        buttonText,
        buttonUrl,
      });
      const mailOptions = {
        from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
        to: email,
        subject,
        html,
      };

      await this.transporter.sendMail(mailOptions);
      this.logger.info(`Billing notification email sent to ${email}`);
    } catch (error) {
      this.logger.error(
        `Failed to send billing notification to ${email}`,
        error,
      );
    }
  }

  async sendPaymentFailedEmail(email: string) {
    return this.sendBillingNotification(
      email,
      'Action Required: Payment Failed',
      'Payment Failed',
      'We were unable to process your recent subscription payment. Your workspace has been placed in a grace period. Please update your payment method to avoid losing access.',
      'Update Billing',
      `${env.frontendUrl}/dashboard/billing`,
    );
  }

  async sendTrialEndingEmail(email: string, daysLeft: number) {
    return this.sendBillingNotification(
      email,
      'Your Trial is Ending Soon',
      'Trial Ending Soon',
      `Your Professional trial ends in ${daysLeft} days. Upgrade now to keep your premium features and unlimited access.`,
      'Upgrade Now',
      `${env.frontendUrl}/dashboard/billing`,
    );
  }

  async sendSubscriptionActivated(
    email: string,
    plan: string,
    trialEndDate?: Date,
  ) {
    const trialMsg = trialEndDate
      ? ` Your 14-day free trial runs until ${trialEndDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`
      : '';
    return this.sendBillingNotification(
      email,
      `Welcome to ClientSync ${plan}!`,
      `You're now on ${plan}!`,
      `Your ${plan} subscription is now active.${trialMsg} Enjoy unlimited projects, unlimited team members, and all premium features.`,
      'Go to Dashboard',
      `${env.frontendUrl}/dashboard`,
    );
  }

  async sendCancellationConfirmation(email: string, accessUntil?: Date) {
    const accessMsg = accessUntil
      ? ` You will retain full access until ${accessUntil.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.`
      : '';
    return this.sendBillingNotification(
      email,
      'Subscription Cancellation Confirmed',
      "We're sorry to see you go",
      `Your subscription has been cancelled.${accessMsg} You can reactivate at any time from the billing page.`,
      'Reactivate Subscription',
      `${env.frontendUrl}/dashboard/billing`,
    );
  }

  async sendUsageLimitWarning(
    email: string,
    resourceType: 'members' | 'projects',
    used: number,
    limit: number,
    plan: string,
  ) {
    const pct = Math.round((used / limit) * 100);
    const resource = resourceType === 'members' ? 'team members' : 'projects';
    return this.sendBillingNotification(
      email,
      `Heads up: You\'re at ${pct}% of your ${resource} limit`,
      `${pct}% of ${resource} limit reached`,
      `Your workspace is using ${used} of ${limit} ${resource} on the ${plan} plan. Upgrade to PRO before you hit the wall and lose the ability to add more.`,
      'Upgrade to PRO',
      `${env.frontendUrl}/dashboard/billing`,
    );
  }

  async sendPaymentReceiptEmail(
    email: string,
    amountPaid: number,
    currency: string,
    invoiceUrl?: string | null,
    bdtEquivalent?: number | null,
  ) {
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amountPaid);
    const bdtNote = bdtEquivalent ? ` (≈ ৳${Math.round(bdtEquivalent)})` : '';
    return this.sendBillingNotification(
      email,
      `Payment Receipt — ${formatted}${bdtNote}`,
      'Payment Successful',
      `We successfully processed your subscription payment of ${formatted}${bdtNote}. Thank you for being a ClientSync member!`,
      invoiceUrl ? 'View Invoice' : undefined,
      invoiceUrl ?? undefined,
    );
  }

  // Fix #16: Trial lifecycle emails
  async sendTrialExpiredNotification(email: string) {
    return this.sendBillingNotification(
      email,
      'Your Trial Has Expired',
      'Trial Ended',
      'Your trial period has ended and your workspace has been downgraded to the Free plan. Upgrade anytime to restore all PRO features — your data is safe.',
      'Upgrade to PRO',
      `${env.frontendUrl}/dashboard/billing`,
    );
  }

  async sendTrialExpiringReminder(email: string, daysLeft: number) {
    return this.sendBillingNotification(
      email,
      `${daysLeft} day${daysLeft === 1 ? '' : 's'} left on your trial`,
      'Trial Ending Soon',
      `Your Professional trial expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}. Upgrade now to keep unlimited projects, team members, and all premium features.`,
      'Upgrade Now',
      `${env.frontendUrl}/dashboard/billing`,
    );
  }

  async sendWeeklyReport(
    email: string,
    recipientName: string,
    orgName: string,
    stats: {
      tasks_created: number;
      tasks_completed: number;
      active_users: number;
    },
  ) {
    try {
      const subject = `${orgName} — Weekly Summary`;
      const html = `
        <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:32px;background:#0b0d12;color:#f5f5f7;border-radius:12px;">
          <h2 style="margin:0 0 8px;font-size:20px;">Weekly Workspace Summary</h2>
          <p style="margin:0 0 24px;color:#888;font-size:14px;">Hi ${recipientName}, here's what happened in <strong>${orgName}</strong> last week.</p>

          <div style="display:flex;gap:16px;margin-bottom:24px;">
            <div style="flex:1;background:#161922;border-radius:8px;padding:20px;text-align:center;">
              <div style="font-size:32px;font-weight:900;color:#6366f1;">${stats.tasks_created ?? 0}</div>
              <div style="font-size:12px;color:#888;margin-top:4px;">Tasks Created</div>
            </div>
            <div style="flex:1;background:#161922;border-radius:8px;padding:20px;text-align:center;">
              <div style="font-size:32px;font-weight:900;color:#10b981;">${stats.tasks_completed ?? 0}</div>
              <div style="font-size:12px;color:#888;margin-top:4px;">Tasks Completed</div>
            </div>
            <div style="flex:1;background:#161922;border-radius:8px;padding:20px;text-align:center;">
              <div style="font-size:32px;font-weight:900;color:#f59e0b;">${stats.active_users ?? 0}</div>
              <div style="font-size:12px;color:#888;margin-top:4px;">Active Members</div>
            </div>
          </div>

          <a href="${env.frontendUrl}/dashboard"
             style="display:block;background:#6366f1;color:#fff;text-align:center;padding:14px;border-radius:8px;font-weight:700;text-decoration:none;font-size:14px;">
            View Dashboard
          </a>

          <p style="margin:24px 0 0;font-size:11px;color:#555;text-align:center;">
            ClientSync · <a href="${env.frontendUrl}/dashboard/settings" style="color:#555;">Unsubscribe from digests</a>
          </p>
        </div>
      `;

      await this.transporter.sendMail({
        from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
        to: email,
        subject,
        html,
      });

      this.logger.info(`Weekly report sent to ${email}`);
    } catch (error) {
      this.logger.error(`Failed to send weekly report to ${email}`, error);
    }
  }
}
