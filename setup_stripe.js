import Stripe from 'stripe';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;

if (!stripeSecretKey) {
  console.error(
    'STRIPE_SECRET_KEY is not set. Add it to your .env before running this script.',
  );
  process.exit(1);
}

const stripe = new Stripe(stripeSecretKey);

async function main() {
  console.log(
    '🚀 Creating products and prices for Starter, Pro, Enterprise plans...',
  );

  const starterProduct = await stripe.products.create({
    name: 'ClientSync Starter',
    description: 'Perfect for small teams and growing projects',
  });

  const proProduct = await stripe.products.create({
    name: 'ClientSync Pro',
    description: 'Full feature access for scaling teams',
  });

  const enterpriseProduct = await stripe.products.create({
    name: 'ClientSync Enterprise',
    description: 'Unlimited everything with SSO and priority support',
  });

  const starterGlobalMonthly = await stripe.prices.create({
    unit_amount: 500,
    currency: 'usd',
    recurring: { interval: 'month' },
    product: starterProduct.id,
  });
  const starterGlobalYearly = await stripe.prices.create({
    unit_amount: 4800,
    currency: 'usd',
    recurring: { interval: 'year' },
    product: starterProduct.id,
  });

  const proGlobalMonthly = await stripe.prices.create({
    unit_amount: 1000,
    currency: 'usd',
    recurring: { interval: 'month' },
    product: proProduct.id,
  });
  const proGlobalYearly = await stripe.prices.create({
    unit_amount: 9600,
    currency: 'usd',
    recurring: { interval: 'year' },
    product: proProduct.id,
  });

  const enterpriseGlobalMonthly = await stripe.prices.create({
    unit_amount: 2500,
    currency: 'usd',
    recurring: { interval: 'month' },
    product: enterpriseProduct.id,
  });
  const enterpriseGlobalYearly = await stripe.prices.create({
    unit_amount: 24000,
    currency: 'usd',
    recurring: { interval: 'year' },
    product: enterpriseProduct.id,
  });

  const starterBdMonthly = await stripe.prices.create({
    unit_amount: 100,
    currency: 'usd',
    recurring: { interval: 'month' },
    product: starterProduct.id,
  });
  const starterBdYearly = await stripe.prices.create({
    unit_amount: 1000,
    currency: 'usd',
    recurring: { interval: 'year' },
    product: starterProduct.id,
  });

  const proBdMonthly = await stripe.prices.create({
    unit_amount: 200,
    currency: 'usd',
    recurring: { interval: 'month' },
    product: proProduct.id,
  });
  const proBdYearly = await stripe.prices.create({
    unit_amount: 2000,
    currency: 'usd',
    recurring: { interval: 'year' },
    product: proProduct.id,
  });

  const enterpriseBdMonthly = await stripe.prices.create({
    unit_amount: 500,
    currency: 'usd',
    recurring: { interval: 'month' },
    product: enterpriseProduct.id,
  });
  const enterpriseBdYearly = await stripe.prices.create({
    unit_amount: 5000,
    currency: 'usd',
    recurring: { interval: 'year' },
    product: enterpriseProduct.id,
  });

  console.log('✅ Prices created successfully in Stripe sandbox!');

  const priceMapping = {
    STRIPE_STARTER_MONTHLY_PRICE_ID: starterGlobalMonthly.id,
    STRIPE_STARTER_YEARLY_PRICE_ID: starterGlobalYearly.id,
    STRIPE_PRO_MONTHLY_PRICE_ID: proGlobalMonthly.id,
    STRIPE_PRO_YEARLY_PRICE_ID: proGlobalYearly.id,
    STRIPE_ENTERPRISE_MONTHLY_PRICE_ID: enterpriseGlobalMonthly.id,
    STRIPE_ENTERPRISE_YEARLY_PRICE_ID: enterpriseGlobalYearly.id,

    STRIPE_BD_STARTER_MONTHLY_PRICE_ID: starterBdMonthly.id,
    STRIPE_BD_STARTER_YEARLY_PRICE_ID: starterBdYearly.id,
    STRIPE_BD_PRO_MONTHLY_PRICE_ID: proBdMonthly.id,
    STRIPE_BD_PRO_YEARLY_PRICE_ID: proBdYearly.id,
    STRIPE_BD_ENTERPRISE_MONTHLY_PRICE_ID: enterpriseBdMonthly.id,
    STRIPE_BD_ENTERPRISE_YEARLY_PRICE_ID: enterpriseBdYearly.id,

    STRIPE_GLOBAL_MONTHLY_PRICE_ID: proGlobalMonthly.id,
    STRIPE_GLOBAL_YEARLY_PRICE_ID: proGlobalYearly.id,
    STRIPE_BD_MONTHLY_PRICE_ID: proBdMonthly.id,
    STRIPE_BD_YEARLY_PRICE_ID: proBdYearly.id,
  };

  function updateEnvFile(envPath) {
    if (!fs.existsSync(envPath)) {
      console.warn(`⚠️ Env file not found at: ${envPath}`);
      return;
    }

    let content = fs.readFileSync(envPath, 'utf8');
    const lines = content.split('\n');

    for (const [key, value] of Object.entries(priceMapping)) {
      let found = false;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim().startsWith(`${key}=`)) {
          lines[i] = `${key}=${value}`;
          found = true;
          break;
        }
      }
      if (!found) {
        lines.push(`${key}=${value}`);
      }
    }

    fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
    console.log(
      `✅ Updated env file: ${path.relative(path.join(__dirname, '..'), envPath)}`,
    );
  }

  const backendEnvPath = path.join(__dirname, '.env');
  updateEnvFile(backendEnvPath);

  const rootEnvPath = path.join(__dirname, '..', '.env');
  updateEnvFile(rootEnvPath);

  console.log('🎉 Stripe subscription setup completed successfully!');
  console.log('\nPrice summary:');
  console.log(
    '  Global  — Starter: $5/mo $48/yr | Pro: $10/mo $96/yr | Enterprise: $25/mo $240/yr',
  );
  console.log(
    '  BD      — Starter: $1/mo $10/yr | Pro: $2/mo  $20/yr | Enterprise: $5/mo  $50/yr',
  );
}

main().catch(console.error);
