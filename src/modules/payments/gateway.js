// Task 5: Payment gateway adapter.
// The rest of the code only talks to this file. Choose the method in .env:
//   PAYMENT_GATEWAY=UPI_QR    student pays the canteen's UPI ID, staff verify (default, no fees)
//   PAYMENT_GATEWAY=RAZORPAY  automatic verification through Razorpay (needs a merchant account)
//   PAYMENT_GATEWAY=FAKE      test gateway for development
const crypto = require('crypto');

const name = () => (process.env.PAYMENT_GATEWAY || 'UPI_QR').toUpperCase();
const isFake = () => name() === 'FAKE';
const isUpiQr = () => name() === 'UPI_QR';

function webhookSecret() {
  const s = process.env.PAYMENT_WEBHOOK_SECRET;
  if (s) return s;
  if (isFake() && process.env.NODE_ENV !== 'production') return 'dev-fake-webhook-secret';
  throw new Error('PAYMENT_WEBHOOK_SECRET is not set');
}

const hmac = (body) => crypto.createHmac('sha256', webhookSecret()).update(body).digest('hex');

// Constant-time comparison so the signature can't be guessed byte by byte.
function verifySignature(rawBody, signature) {
  if (!rawBody || typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(hmac(rawBody), 'hex');
  const given = Buffer.from(signature, 'hex');
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// Creates the gateway's own order for the amount WE calculated.
async function createOrder({ amountPaise, currency, receipt }) {
  if (isFake()) {
    return { gatewayOrderId: 'order_fake_' + crypto.randomBytes(8).toString('hex'), keyId: 'fake_key' };
  }
  if (isUpiQr()) {
    return { gatewayOrderId: 'upi_' + crypto.randomBytes(8).toString('hex'), keyId: null };
  }
  if (name() === 'RAZORPAY') {
    const keyId = process.env.PAYMENT_KEY_ID, secret = process.env.PAYMENT_KEY_SECRET;
    if (!keyId || !secret) throw new Error('Razorpay keys are missing in .env');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Basic ' + Buffer.from(`${keyId}:${secret}`).toString('base64')
      },
      body: JSON.stringify({ amount: amountPaise, currency, receipt })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.id) throw new Error('Razorpay order creation failed: ' + (data.error && data.error.description));
    return { gatewayOrderId: data.id, keyId };
  }
  throw new Error(`Unknown PAYMENT_GATEWAY "${name()}"`);
}

// Reads a webhook body (Razorpay format; the fake gateway uses the same format).
function parseEvent(body, headers) {
  const p = body && body.payload && body.payload.payment && body.payload.payment.entity;
  if (!p) return null;
  return {
    eventId: headers['x-razorpay-event-id'] || null,
    type: body.event, // 'payment.captured' | 'payment.failed' | others ignored
    gatewayOrderId: p.order_id,
    gatewayPaymentId: p.id,
    amountPaise: p.amount,
    currency: p.currency,
    method: p.method || null,
    failureReason: p.error_description || null
  };
}

module.exports = { name, isFake, isUpiQr, verifySignature, createOrder, parseEvent, sign: hmac };
