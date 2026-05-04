import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { Logger } from '../logger/logger.js';

export class EmailService {
  private transporter: nodemailer.Transporter;
  private logger = Logger;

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

  async sendVerificationEmail(email: string, otp: string) {
    const mailOptions = {
      from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
      to: email,
      subject: 'Verify your ClientSync account',
      text: `Your verification code is: ${otp}. It expires in 15 minutes.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Welcome to ClientSync!</h2>
          <p>Please use the following OTP to verify your email address:</p>
          <div style="background-color: #f4f4f4; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
            ${otp}
          </div>
          <p>This code will expire in 15 minutes.</p>
        </div>
      `,
    };

    try {
      const info = await this.transporter.sendMail(mailOptions);
      this.logger.info(`Verification email sent to ${email}`);
      if (!env.smtp.host) {
        this.logger.info(`[MOCK EMAIL] To: ${email} | OTP: ${otp}`);
      }
    } catch (error) {
      this.logger.error(`Failed to send verification email to ${email}`, error);
      throw new Error('Failed to send email');
    }
  }

  async sendPasswordResetEmail(email: string, token: string) {
    const resetUrl = `${env.frontendUrl}/auth/reset-password?token=${token}`;

    const mailOptions = {
      from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
      to: email,
      subject: 'Reset your ClientSync password',
      text: `You requested a password reset. Please click the following link to reset your password: ${resetUrl}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Password Reset Request</h2>
          <p>You recently requested to reset your password for your ClientSync account.</p>
          <p>Click the button below to reset it:</p>
          <a href="${resetUrl}" style="display: inline-block; background-color: #000; color: #fff; padding: 10px 20px; text-decoration: none; border-radius: 5px; margin: 20px 0;">Reset Password</a>
          <p>If you didn't request this, you can safely ignore this email.</p>
          <p style="font-size: 12px; color: #666; margin-top: 30px;">Or copy and paste this link: ${resetUrl}</p>
        </div>
      `,
    };

    try {
      const info = await this.transporter.sendMail(mailOptions);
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
    const mailOptions = {
      from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
      to: email,
      subject: `New Task Assigned: ${taskName}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
          <h2 style="color: #3b82f6;">New Task Assigned</h2>
          <p>Hello ${userName},</p>
          <p>You have been assigned a new task <strong>"${taskName}"</strong> in the project <strong>"${projectName}"</strong>.</p>
          <p>Log in to your dashboard to view more details.</p>
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #eee; font-size: 12px; color: #666;">
            &copy; ${new Date().getFullYear()} ClientSync. All rights reserved.
          </div>
        </div>
      `,
    };

    try {
      await this.transporter.sendMail(mailOptions);
      this.logger.info(`Task assignment email sent to ${email}`);
    } catch (error) {
      this.logger.error(
        `Failed to send task assignment email to ${email}`,
        error,
      );
    }
  }

  async sendInvitationEmail(email: string, role: string, inviteUrl: string) {
    const mailOptions = {
      from: env.smtp.from || '"ClientSync" <noreply@clientsync.app>',
      to: email,
      subject: 'You have been invited to join a team on ClientSync',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
          <h2 style="color: #3b82f6;">Team Invitation</h2>
          <p>You have been invited to join a team on ClientSync as a <strong>${role}</strong>.</p>
          <p>Click the button below to accept the invitation and set up your account:</p>
          <a href="${inviteUrl}" style="display: inline-block; background-color: #3b82f6; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; margin: 20px 0;">Accept Invitation</a>
          <p>This invitation will expire in 7 days.</p>
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #eee; font-size: 12px; color: #666;">
            &copy; ${new Date().getFullYear()} ClientSync. All rights reserved.
          </div>
        </div>
      `,
    };

    try {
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
}
