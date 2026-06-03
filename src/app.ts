import cors from 'cors';
import { formatISO } from 'date-fns';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import { AppError } from './common/exceptions/app-error.js';
import { ResponseInterceptor } from './common/interceptor/response.interceptor.js';
import { ErrorMiddleware } from './common/middleware/error.middleware.js';
import { RequestLogger } from './common/middleware/request-logger.middleware.js';
import { API_PREFIX } from './config/constants.js';
import { env } from './config/env.js';
import { swaggerSpec } from './config/swagger.js';
import activityRoutes from './modules/activity/routes/activity.route.js';
import notificationRoutes from './modules/activity/routes/notification.route.js';
import adminRoutes from './modules/admin/routes/admin.route.js';
import authRoutes from './modules/auth/routes/auth.route.js';
import { StripeController } from './modules/organization/controllers/stripe.controller.js';
import organizationRoutes from './modules/organization/routes/organization.route.js';
import stripeRoutes from './modules/organization/routes/stripe.route.js';
import projectRoutes from './modules/project/routes/project.route.js';
import supportRoutes from './modules/support/routes/support.route.js';
import userRoutes from './modules/user/routes/user.route.js';

const app = express();

app.use(RequestLogger.log);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
// Fix #3: Reject wildcard CORS in production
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
    // Don't fully skip in dev — use a high limit instead so the system is still exercised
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

app.use(`${API_PREFIX}/organizations/:orgId/projects/import`, express.json({ limit: '5mb' }));
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

app.use(ResponseInterceptor.handle);

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: formatISO(new Date()),
  });
});

if (env.nodeEnv === 'development') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(`${API_PREFIX}/users`, userRoutes);
app.use(`${API_PREFIX}/organizations`, stripeRoutes); // includes public /plans
app.use(`${API_PREFIX}/organizations`, organizationRoutes);
app.use(`${API_PREFIX}/organizations`, projectRoutes);
app.use(`${API_PREFIX}/organizations`, notificationRoutes);
app.use(`${API_PREFIX}/organizations`, activityRoutes);
app.use(`${API_PREFIX}/admin`, adminRoutes);
app.use(`${API_PREFIX}/support`, supportRoutes);

app.use((_req, _res, next) => {
  next(new AppError('Route not found', 404));
});

app.use(ErrorMiddleware.handle);

export default app;
