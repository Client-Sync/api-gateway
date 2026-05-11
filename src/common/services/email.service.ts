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
}
