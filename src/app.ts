import cookieParser from 'cookie-parser';
import cors from 'cors';
import { formatISO } from 'date-fns';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import { AppError } from './common/exceptions/app-error.js';
import { ResponseInterceptor } from './common/interceptor/response.interceptor.js';
import { correlationIdMiddleware } from './common/middleware/correlation-id.middleware.js';
import { ErrorMiddleware } from './common/middleware/error.middleware.js';
import { orgRateLimiter } from './common/middleware/org-rate-limiter.middleware.js';
import { RequestLogger } from './common/middleware/request-logger.middleware.js';
import { API_PREFIX } from './config/constants.js';
import { AppDataSource } from './config/data-source.js';
import { env } from './config/env.js';
import { swaggerSpec } from './config/swagger.js';
import activityRoutes from './modules/activity/routes/activity.route.js';
import notificationRoutes, {
  pushSubscriptionRouter,
  userNotificationRouter,
} from './modules/activity/routes/notification.route.js';
import adminRoutes from './modules/admin/routes/admin.route.js';
import authRoutes from './modules/auth/routes/auth.route.js';
import { StripeController } from './modules/organization/controllers/stripe.controller.js';
import organizationRoutes from './modules/organization/routes/organization.route.js';
import stripeRoutes from './modules/organization/routes/stripe.route.js';
import projectRoutes from './modules/project/routes/project.route.js';
import scimRouter from './modules/scim/scim.router.js';
import supportRoutes from './modules/support/routes/support.route.js';
import userRoutes from './modules/user/routes/user.route.js';
import teamsRouter from './modules/organization/teams.routes.js';
import inviteBulkExportRouter from './modules/organization/invite-bulk-export.routes.js';
import analyticsRouter from './modules/organization/analytics.routes.js';
import { webhookRouter } from './modules/organization/webhook.routes.js';
import projectTemplateRouter from './modules/project/project-template.routes.js';
import guestMemberRouter from './modules/organization/guest-member.routes.js';

const app = express();

app.use(correlationIdMiddleware);
app.use(RequestLogger.log);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);

const corsOrigin = env.cors.origin;
if (env.isProduction && corsOrigin === '*') {
  console.error(
    '🔴 FATAL: CORS_ORIGIN cannot be "*" in production. Set it to your frontend domain(s).',
  );
  process.exit(1);
}

app.use(
  cors({
    origin: corsOrigin === '*' ? '*' : corsOrigin.split(','),
    credentials: true,
  }),
);

app.use(
  rateLimit({
    windowMs: env.rateLimit.windowMs,
    max: env.isDevelopment ? 10000 : env.rateLimit.max,

    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      statusCode: 429,
      message: 'Too many requests, please try again later.',
      data: null,
    },
  }),
);

const stripeController = new StripeController();
app.post(
  `${API_PREFIX}/organizations/webhook`,
  express.raw({ type: 'application/json' }),
  stripeController.webhook,
);

app.use(
  `${API_PREFIX}/organizations/:orgId/projects/import`,
  express.json({ limit: '5mb' }),
);
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

app.use(cookieParser());
app.use(orgRateLimiter);
app.use(ResponseInterceptor.handle);

app.get('/health', async (_req, res) => {
  const checks: Record<string, 'ok' | 'error'> = {};
  let isHealthy = true;

  try {
    await AppDataSource.query('SELECT 1');
    checks.database = 'ok';
  } catch {
    checks.database = 'error';
    isHealthy = false;
  }

  try {
    const { redis } = await import('./config/redis.js');
    const pong = await redis.ping();
    checks.redis = pong === 'PONG' ? 'ok' : 'error';
    if (checks.redis === 'error') isHealthy = false;
  } catch {
    checks.redis = 'error';
    isHealthy = false;
  }

  const statusCode = isHealthy ? 200 : 503;
  res.status(statusCode).json({
    status: isHealthy ? 'ok' : 'degraded',
    uptime: process.uptime(),
    timestamp: formatISO(new Date()),
    checks,
  });
});

if (env.nodeEnv === 'development') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(`${API_PREFIX}/users`, userRoutes);
app.use(`${API_PREFIX}/organizations`, stripeRoutes);
app.use(`${API_PREFIX}/organizations`, organizationRoutes);
app.use(`${API_PREFIX}/organizations`, projectRoutes);
app.use(`${API_PREFIX}/organizations`, notificationRoutes);
app.use(`${API_PREFIX}/organizations`, activityRoutes);

app.use(API_PREFIX, userNotificationRouter);
app.use(API_PREFIX, pushSubscriptionRouter);
app.use(`${API_PREFIX}/admin`, adminRoutes);
app.use(`${API_PREFIX}/support`, supportRoutes);

app.use(`${API_PREFIX}/organizations`, teamsRouter);
app.use(`${API_PREFIX}/organizations`, inviteBulkExportRouter);
app.use(`${API_PREFIX}/organizations`, analyticsRouter);
app.use(`${API_PREFIX}/organizations`, webhookRouter);
app.use(`${API_PREFIX}/organizations`, projectTemplateRouter);
app.use(`${API_PREFIX}/organizations`, guestMemberRouter);

app.use('/scim/v2', scimRouter);

app.use((_req, _res, next) => {
  next(new AppError('Route not found', 404));
});

app.use(ErrorMiddleware.handle);

export default app;
