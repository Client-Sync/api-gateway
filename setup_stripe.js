import Stripe from 'stripe';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const stripe = new Stripe(
  'sk_test_51TT1ShIGGei3qmUhkRAlfFwDoGyDn9hVCqoJYDBIqOUtuNQdoQTV6erxFp0o5bvtXCesovlvtjAiGJzH3DjPMbpn00pXyKhw83',
);

async function main() {
  console.log('🚀 Creating products and prices for Basic and Pro plans in Stripe...');

  // 1. Create Basic Product
  const basicProduct = await stripe.products.create({
    name: 'ClientSync Basic',
    description: 'Perfect for small teams and growing projects',
  });

  // 2. Create Pro Product
  const proProduct = await stripe.products.create({
    name: 'ClientSync Pro',
    description: 'Full infrastructure access and enterprise scaling tools',
  });

  // 3. Create Prices for Basic Plan
  const basicGlobalMonthly = await stripe.prices.create({
    unit_amount: 199, // $1.99
    currency: 'usd',
    recurring: { interval: 'month' },
    product: basicProduct.id,
  });

  const basicGlobalYearly = await stripe.prices.create({
    unit_amount: 1999, // $19.99
    currency: 'usd',
    recurring: { interval: 'year' },
    product: basicProduct.id,
  });

  const basicBdMonthly = await stripe.prices.create({
    unit_amount: 100, // $1.00
    currency: 'usd',
    recurring: { interval: 'month' },
    product: basicProduct.id,
  });

  const basicBdYearly = await stripe.prices.create({
    unit_amount: 1000, // $10.00
    currency: 'usd',
    recurring: { interval: 'year' },
    product: basicProduct.id,
  });

  // 4. Create Prices for Pro Plan
  const proGlobalMonthly = await stripe.prices.create({
    unit_amount: 499, // $4.99
    currency: 'usd',
    recurring: { interval: 'month' },
    product: proProduct.id,
  });

  const proGlobalYearly = await stripe.prices.create({
    unit_amount: 4999, // $49.99
    currency: 'usd',
    recurring: { interval: 'year' },
    product: proProduct.id,
  });

  const proBdMonthly = await stripe.prices.create({
    unit_amount: 250, // $2.50
    currency: 'usd',
    recurring: { interval: 'month' },
    product: proProduct.id,
  });

  const proBdYearly = await stripe.prices.create({
    unit_amount: 2500, // $25.00
    currency: 'usd',
    recurring: { interval: 'year' },
    product: proProduct.id,
  });

  console.log('✅ Prices created successfully in Stripe sandbox!');

  const priceMapping = {
    STRIPE_BASIC_MONTHLY_PRICE_ID: basicGlobalMonthly.id,
    STRIPE_BASIC_YEARLY_PRICE_ID: basicGlobalYearly.id,
    STRIPE_PRO_MONTHLY_PRICE_ID: proGlobalMonthly.id,
    STRIPE_PRO_YEARLY_PRICE_ID: proGlobalYearly.id,

    STRIPE_BD_BASIC_MONTHLY_PRICE_ID: basicBdMonthly.id,
    STRIPE_BD_BASIC_YEARLY_PRICE_ID: basicBdYearly.id,
    STRIPE_BD_PRO_MONTHLY_PRICE_ID: proBdMonthly.id,
    STRIPE_BD_PRO_YEARLY_PRICE_ID: proBdYearly.id,

    // Legacy (mapped to PRO)
    STRIPE_GLOBAL_MONTHLY_PRICE_ID: proGlobalMonthly.id,
    STRIPE_GLOBAL_YEARLY_PRICE_ID: proGlobalYearly.id,
    STRIPE_BD_MONTHLY_PRICE_ID: proBdMonthly.id,
    STRIPE_BD_YEARLY_PRICE_ID: proBdYearly.id,
  };

  // Helper to update env files
  function updateEnvFile(envPath) {
    if (!fs.existsSync(envPath)) {
      console.warn(`⚠️ Env file not found at: ${envPath}`);
      return;
    }
    
    let content = fs.readFileSync(envPath, 'utf8');
    const lines = content.split('\n');

    for (const [key, value] of Object.entries(priceMapping)) {
      const regex = new RegExp(`^${key}=.*`);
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
    console.log(`✅ Updated env file: ${path.relative(path.join(__dirname, '..'), envPath)}`);
  }

  // Update backend env
  const backendEnvPath = path.join(__dirname, 'express-typescript-typeorm-postgres-app', '.env');
  updateEnvFile(backendEnvPath);

  // Update root env
  const rootEnvPath = path.join(__dirname, '.env');
  updateEnvFile(rootEnvPath);

  console.log('🎉 Stripe subscription setup completed successfully!');
}

main().catch(console.error);
