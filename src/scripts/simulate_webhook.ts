import Stripe from 'stripe';
import axios from 'axios';
import crypto from 'crypto';

/**
 * STRIPE WEBHOOK SIMULATOR
 * This script bypasses the signature check if the webhook secret matches
 * or if we manually construct a valid header.
 */

const WEBHOOK_SECRET = 'whsec_test_secret'; // In a real test, this would be your local secret
const WEBHOOK_URL = 'http://localhost:4000/api/v1/organizations/webhook';

async function simulateWebhook(eventType: string, dataObject: any) {
  const payload = JSON.stringify({
    id: 'evt_test' + Date.now(),
    type: eventType,
    data: {
      object: dataObject,
    },
  });

  // Generate a fake stripe signature for testing if the server allows whsec_test_secret
  const timestamp = Math.floor(Date.now() / 1000);
  const signedPayload = `${timestamp}.${payload}`;
  const signature = crypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(signedPayload)
    .digest('hex');

  const stripeSignature = `t=${timestamp},v1=${signature}`;

  console.log(`Sending ${eventType}...`);

  try {
    const response = await axios.post(WEBHOOK_URL, payload, {
      headers: {
        'stripe-signature': stripeSignature,
        'Content-Type': 'application/json',
      },
    });
    console.log(
      `✅ Success: ${response.status} - ${JSON.stringify(response.data)}`,
    );
  } catch (error: any) {
    console.error(
      `❌ Failed: ${error.response?.status} - ${error.response?.data?.message || error.message}`,
    );
  }
}

// 1. Simulate Payment Failure
async function testPaymentFailure() {
  await simulateWebhook('invoice.payment_failed', {
    id: 'in_test_failure',
    subscription: 'sub_test_123', // Replace with a real sub ID from your DB for a full E2E test
    customer: 'cus_test_123',
  });
}

// 2. Simulate Trial Ending
async function testTrialEnding() {
  await simulateWebhook('customer.subscription.trial_will_end', {
    id: 'sub_test_123',
    customer: 'cus_test_123',
  });
}

// Run tests
const action = process.argv[2];
if (action === 'failure') testPaymentFailure();
else if (action === 'trial') testTrialEnding();
else {
  console.log('Usage: ts-node simulate_webhook.ts [failure|trial]');
}
