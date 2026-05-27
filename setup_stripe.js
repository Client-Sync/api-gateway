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
  console.log('Creating products and prices in Stripe...');

  const globalProduct = await stripe.products.create({
    name: 'ClientSync Global',
  });

  const bdProduct = await stripe.products.create({
    name: 'ClientSync BD Regional',
  });

  const globalMonthly = await stripe.prices.create({
    unit_amount: 199,
    currency: 'usd',
    recurring: { interval: 'month' },
    product: globalProduct.id,
  });

  const globalYearly = await stripe.prices.create({
    unit_amount: 1999,
    currency: 'usd',
    recurring: { interval: 'year' },
    product: globalProduct.id,
  });

  const bdMonthly = await stripe.prices.create({
    unit_amount: 100,
    currency: 'usd',
    recurring: { interval: 'month' },
    product: bdProduct.id,
  });

  const bdYearly = await stripe.prices.create({
    unit_amount: 1000,
    currency: 'usd',
    recurring: { interval: 'year' },
    product: bdProduct.id,
  });

  console.log('Prices created successfully!');
  console.log(`Global Monthly: ${globalMonthly.id}`);
  console.log(`Global Yearly: ${globalYearly.id}`);
  console.log(`BD Monthly: ${bdMonthly.id}`);
  console.log(`BD Yearly: ${bdYearly.id}`);

  // Update backend .env
  const backendEnvPath = path.join(
    __dirname,
    'express-typescript-typeorm-postgres-app',
    '.env',
  );
  let backendEnv = fs.readFileSync(backendEnvPath, 'utf8');
  backendEnv = backendEnv.replace(
    /STRIPE_GLOBAL_MONTHLY_PRICE_ID=.*/,
    `STRIPE_GLOBAL_MONTHLY_PRICE_ID=${globalMonthly.id}`,
  );
  backendEnv = backendEnv.replace(
    /STRIPE_GLOBAL_YEARLY_PRICE_ID=.*/,
    `STRIPE_GLOBAL_YEARLY_PRICE_ID=${globalYearly.id}`,
  );
  backendEnv = backendEnv.replace(
    /STRIPE_BD_MONTHLY_PRICE_ID=.*/,
    `STRIPE_BD_MONTHLY_PRICE_ID=${bdMonthly.id}`,
  );
  backendEnv = backendEnv.replace(
    /STRIPE_BD_YEARLY_PRICE_ID=.*/,
    `STRIPE_BD_YEARLY_PRICE_ID=${bdYearly.id}`,
  );
  fs.writeFileSync(backendEnvPath, backendEnv);

  // Update root .env
  const rootEnvPath = path.join(__dirname, '.env');
  let rootEnv = fs.readFileSync(rootEnvPath, 'utf8');
  rootEnv = rootEnv.replace(
    /STRIPE_GLOBAL_MONTHLY_PRICE_ID=.*/,
    `STRIPE_GLOBAL_MONTHLY_PRICE_ID=${globalMonthly.id}`,
  );
  rootEnv = rootEnv.replace(
    /STRIPE_GLOBAL_YEARLY_PRICE_ID=.*/,
    `STRIPE_GLOBAL_YEARLY_PRICE_ID=${globalYearly.id}`,
  );
  rootEnv = rootEnv.replace(
    /STRIPE_BD_MONTHLY_PRICE_ID=.*/,
    `STRIPE_BD_MONTHLY_PRICE_ID=${bdMonthly.id}`,
  );
  rootEnv = rootEnv.replace(
    /STRIPE_BD_YEARLY_PRICE_ID=.*/,
    `STRIPE_BD_YEARLY_PRICE_ID=${bdYearly.id}`,
  );
  fs.writeFileSync(rootEnvPath, rootEnv);

  console.log('.env files updated successfully!');
}

main().catch(console.error);
