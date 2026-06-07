import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(5000),

  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),

  DB_HOST: z.string(),
  DB_PORT: z.coerce.number().default(5432),
  DB_USER: z.string(),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string(),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  // Redis Sentinel (optional — set these to enable HA mode)
  // REDIS_SENTINEL_HOSTS: comma-separated "host:port" e.g. "s1:26379,s2:26379,s3:26379"
  REDIS_SENTINEL_HOSTS: z.string().optional(),
  REDIS_SENTINEL_NAME: z.string().default('mymaster'),
  REDIS_SENTINEL_PASSWORD: z.string().optional(),
  SEED_DATABASE: z.string().default('false'),
  ENCRYPTION_SECRET: z
    .string()
    .min(32)
    .default('default_very_long_secret_key_32_chars_long'),

  CORS_ORIGIN: z.string().default('*'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().default(100),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

  STRIPE_SECRET_KEY: z.string().default('sk_test_placeholder'),
  STRIPE_WEBHOOK_SECRET: z.string().default('whsec_placeholder'),

  // Per-plan Stripe Price IDs (Global region)
  STRIPE_STARTER_MONTHLY_PRICE_ID: z
    .string()
    .default('price_placeholder_starter_mo'),
  STRIPE_STARTER_YEARLY_PRICE_ID: z
    .string()
    .default('price_placeholder_starter_yr'),
  STRIPE_PRO_MONTHLY_PRICE_ID: z.string().default('price_placeholder_pro_mo'),
  STRIPE_PRO_YEARLY_PRICE_ID: z.string().default('price_placeholder_pro_yr'),
  STRIPE_ENTERPRISE_MONTHLY_PRICE_ID: z
    .string()
    .default('price_placeholder_enterprise_mo'),
  STRIPE_ENTERPRISE_YEARLY_PRICE_ID: z
    .string()
    .default('price_placeholder_enterprise_yr'),

  // Per-plan Stripe Price IDs (BD regional)
  STRIPE_BD_STARTER_MONTHLY_PRICE_ID: z
    .string()
    .default('price_placeholder_bd_starter_mo'),
  STRIPE_BD_STARTER_YEARLY_PRICE_ID: z
    .string()
    .default('price_placeholder_bd_starter_yr'),
  STRIPE_BD_PRO_MONTHLY_PRICE_ID: z
    .string()
    .default('price_placeholder_bd_pro_mo'),
  STRIPE_BD_PRO_YEARLY_PRICE_ID: z
    .string()
    .default('price_placeholder_bd_pro_yr'),
  STRIPE_BD_ENTERPRISE_MONTHLY_PRICE_ID: z
    .string()
    .default('price_placeholder_bd_enterprise_mo'),
  STRIPE_BD_ENTERPRISE_YEARLY_PRICE_ID: z
    .string()
    .default('price_placeholder_bd_enterprise_yr'),

  // Legacy — kept for backward compatibility, mapped to PRO
  STRIPE_GLOBAL_MONTHLY_PRICE_ID: z
    .string()
    .default('price_placeholder_global_mo'),
  STRIPE_GLOBAL_YEARLY_PRICE_ID: z
    .string()
    .default('price_placeholder_global_yr'),
  STRIPE_BD_MONTHLY_PRICE_ID: z.string().default('price_placeholder_bd_mo'),
  STRIPE_BD_YEARLY_PRICE_ID: z.string().default('price_placeholder_bd_yr'),
  FRONTEND_URL: z.string().default('http://localhost:3000'),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),

  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string(),
  SUPABASE_STORAGE_BUCKET: z.string().default('project-files'),

  SUPABASE_STORAGE_ENDPOINT: z.string().url(),
  SUPABASE_STORAGE_REGION: z.string().default('ap-southeast-2'),
  SUPABASE_STORAGE_ACCESS_KEY_ID: z.string(),
  SUPABASE_STORAGE_SECRET_ACCESS_KEY: z.string(),

  // Web Push / VAPID (generate once with: npx web-push generate-vapid-keys)
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:support@clientsync.io'),

  LIVEKIT_URL: z
    .string()
    .url()
    .default('https://your-livekit-server.example.com'),
  LIVEKIT_WS_URL: z.string().default('wss://your-livekit-server.example.com'),
  LIVEKIT_API_KEY: z.string().default('devkey'),
  LIVEKIT_API_SECRET: z
    .string()
    .default('devsecret_at_least_32_chars_long_here'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const config = parsed.data;

export const env = {
  port: config.PORT,
  nodeEnv: config.NODE_ENV,
  logLevel: config.LOG_LEVEL,
  isProduction: config.NODE_ENV === 'production',
  isDevelopment: config.NODE_ENV === 'development',

  db: {
    host: config.DB_HOST,
    port: config.DB_PORT,
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    name: config.DB_NAME,
    seed: config.SEED_DATABASE === 'true',
    redisUrl: config.REDIS_URL,
    redisSentinelHosts: config.REDIS_SENTINEL_HOSTS,
    redisSentinelName: config.REDIS_SENTINEL_NAME,
    redisSentinelPassword: config.REDIS_SENTINEL_PASSWORD,
  },

  cors: {
    origin: config.CORS_ORIGIN,
  },

  rateLimit: {
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    max: config.RATE_LIMIT_MAX,
  },

  jwt: {
    accessSecret: config.JWT_ACCESS_SECRET,
    refreshSecret: config.JWT_REFRESH_SECRET,
    accessExpiresIn: config.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: config.JWT_REFRESH_EXPIRES_IN,
  },

  stripe: {
    secretKey: config.STRIPE_SECRET_KEY,
    webhookSecret: config.STRIPE_WEBHOOK_SECRET,
    prices: {
      global: {
        starter: {
          monthly: config.STRIPE_STARTER_MONTHLY_PRICE_ID,
          yearly: config.STRIPE_STARTER_YEARLY_PRICE_ID,
        },
        pro: {
          monthly: config.STRIPE_PRO_MONTHLY_PRICE_ID,
          yearly: config.STRIPE_PRO_YEARLY_PRICE_ID,
        },
        enterprise: {
          monthly: config.STRIPE_ENTERPRISE_MONTHLY_PRICE_ID,
          yearly: config.STRIPE_ENTERPRISE_YEARLY_PRICE_ID,
        },
      },
      bd: {
        starter: {
          monthly: config.STRIPE_BD_STARTER_MONTHLY_PRICE_ID,
          yearly: config.STRIPE_BD_STARTER_YEARLY_PRICE_ID,
        },
        pro: {
          monthly: config.STRIPE_BD_PRO_MONTHLY_PRICE_ID,
          yearly: config.STRIPE_BD_PRO_YEARLY_PRICE_ID,
        },
        enterprise: {
          monthly: config.STRIPE_BD_ENTERPRISE_MONTHLY_PRICE_ID,
          yearly: config.STRIPE_BD_ENTERPRISE_YEARLY_PRICE_ID,
        },
      },
    },
    // Legacy IDs (backward compat — mapped to PRO)
    globalMonthlyPriceId: config.STRIPE_GLOBAL_MONTHLY_PRICE_ID,
    globalYearlyPriceId: config.STRIPE_GLOBAL_YEARLY_PRICE_ID,
    bdMonthlyPriceId: config.STRIPE_BD_MONTHLY_PRICE_ID,
    bdYearlyPriceId: config.STRIPE_BD_YEARLY_PRICE_ID,
  },

  smtp: {
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    user: config.SMTP_USER,
    password: config.SMTP_PASSWORD,
    from: config.SMTP_FROM,
  },

  frontendUrl: config.FRONTEND_URL,

  supabase: {
    url: config.SUPABASE_URL,
    serviceRoleKey: config.SUPABASE_SERVICE_ROLE_KEY,
    bucket: config.SUPABASE_STORAGE_BUCKET,
    s3: {
      endpoint: config.SUPABASE_STORAGE_ENDPOINT,
      region: config.SUPABASE_STORAGE_REGION,
      accessKeyId: config.SUPABASE_STORAGE_ACCESS_KEY_ID,
      secretAccessKey: config.SUPABASE_STORAGE_SECRET_ACCESS_KEY,
    },
  },
  encryptionSecret: config.ENCRYPTION_SECRET,

  webPush: {
    vapidPublicKey: config.VAPID_PUBLIC_KEY,
    vapidPrivateKey: config.VAPID_PRIVATE_KEY,
    vapidSubject: config.VAPID_SUBJECT,
  },

  liveKit: {
    url: config.LIVEKIT_URL,
    wsUrl: config.LIVEKIT_WS_URL,
    apiKey: config.LIVEKIT_API_KEY,
    apiSecret: config.LIVEKIT_API_SECRET,
  },
};
