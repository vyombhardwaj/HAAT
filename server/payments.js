import crypto from 'node:crypto';

const API_URL = 'https://api.razorpay.com/v1';

export const razorpayEnabled = () => Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

export async function razorpayRequest(path, { method = 'GET', body } = {}) {
  if (!razorpayEnabled()) {
    const error = new Error('Online payments are not configured. Set the Razorpay keys on the server.');
    error.status = 503;
    throw error;
  }

  const credentials = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${credentials}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error?.description || 'Razorpay could not process the payment request');
    error.status = response.status >= 500 ? 502 : 400;
    throw error;
  }
  return data;
}

export function validSignature(value, expected) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) return false;
  const actualBuffer = Buffer.from(value, 'hex');
  const expectedBuffer = Buffer.from(expected, 'hex');
  return actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

export function paymentSignature(orderId, paymentId) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

export function webhookSignature(body) {
  return crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(body)
    .digest('hex');
}
