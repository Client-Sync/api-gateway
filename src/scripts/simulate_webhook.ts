import Stripe from 'stripe';
import axios from 'axios';
import crypto from 'crypto';

const WEBHOOK_SECRET = 'whsec_test_secret';
const WEBHOOK_URL = 'http://localhost:4000/api/v1/organizations/webhook';

async function simulateWebhook(
  eventType: string,
  dataObject: Record<string, unknown>,
) {
  const payload = JSON.stringify({
    id: 'evt_test' + Date.now(),
    type: eventType,
    data: {
      object: dataObject,
    },
  });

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
  } catch (error: unknown) {
    const axiosError = error as {
      response?: { status?: number; data?: { message?: string } };
      message?: string;
    };
    console.error(
      `❌ Failed: ${axiosError.response?.status} - ${axiosError.response?.data?.message ?? (error instanceof Error ? error.message : String(error))}`,
    );
  }
}

async function testPaymentFailure() {
  await simulateWebhook('invoice.payment_failed', {
    id: 'in_test_failure',
    subscription: 'sub_test_123',
    customer: 'cus_test_123',
  });
}

async function testTrialEnding() {
  await simulateWebhook('customer.subscription.trial_will_end', {
    id: 'sub_test_123',
    customer: 'cus_test_123',
  });
}

const action = process.argv[2];
if (action === 'failure') testPaymentFailure();
else if (action === 'trial') testTrialEnding();
else {
  console.log('Usage: ts-node simulate_webhook.ts [failure|trial]');
}
