import express, { Router } from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { protect, adminOnly } from '../middleware/auth.js';
import { sendOrderConfirmation } from '../email.js';
import {
  paymentSignature,
  razorpayEnabled,
  razorpayRequest,
  validSignature,
  webhookSignature,
} from '../payments.js';

const router = Router();
export const webhookRouter = Router();

function httpError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getAddress(address) {
  const fields = ['fullName', 'phone', 'line', 'city', 'pincode'];
  if (!address || fields.some((field) => typeof address[field] !== 'string' || !address[field].trim())) {
    throw httpError('Please enter a complete delivery address');
  }
  if (!/^[0-9]{10}$/.test(address.phone) || !/^[0-9]{6}$/.test(address.pincode)) {
    throw httpError('Enter a valid 10-digit mobile number and 6-digit pincode');
  }
  return Object.fromEntries(fields.map((field) => [field, address[field].trim()]));
}

async function getOrderLines(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    throw httpError('Your cart is empty');
  }

  const quantities = new Map();
  for (const item of items) {
    if (!mongoose.Types.ObjectId.isValid(item?.product) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 10) {
      throw httpError('Your cart contains an invalid product or quantity');
    }
    quantities.set(item.product, (quantities.get(item.product) || 0) + item.qty);
  }
  if ([...quantities.values()].some((qty) => qty > 10)) throw httpError('You can order at most 10 of each product');

  const products = await Product.find({ _id: { $in: [...quantities.keys()] } });
  if (products.length !== quantities.size) throw httpError('A product in your cart is no longer available');

  const lines = products.map((product) => {
    const qty = quantities.get(product.id);
    if (product.stock < qty) throw httpError(`Only ${product.stock} left of ${product.name}`);
    return { product: product._id, name: product.name, price: product.price, image: product.image, qty };
  });
  return { lines, total: lines.reduce((sum, line) => sum + line.price * line.qty, 0) };
}

async function changeStock(lines, direction) {
  const changed = [];
  for (const line of lines) {
    const filter = { _id: line.product };
    if (direction < 0) filter.stock = { $gte: line.qty };
    const result = await Product.updateOne(filter, { $inc: { stock: direction * line.qty } });
    if (result.modifiedCount !== 1) {
      for (const previous of changed) {
        await Product.updateOne({ _id: previous.product }, { $inc: { stock: previous.qty } });
      }
      throw httpError(`Only ${line.name} stock remaining changed. Please review your cart.`, 409);
    }
    changed.push(line);
  }
}

async function sendConfirmation(order, email) {
  try {
    const sent = await sendOrderConfirmation(order, email);
    if (sent) {
      order.confirmationEmailSent = true;
      try {
        await order.save();
      } catch (error) {
        order.confirmationEmailSent = false;
        console.error(`Could not save confirmation-email status for order ${order.id}:`, error.message);
        return false;
      }
    }
    return sent;
  } catch (error) {
    console.error(`Order confirmation email failed for order ${order.id}:`, error.message);
    return false;
  }
}

async function finishPaidOrder(order, payment) {
  if (order.paymentStatus === 'Paid') {
    if (!order.confirmationEmailSent) {
      const user = await User.findById(order.user).select('email');
      if (user) await sendConfirmation(order, user.email);
    }
    return order;
  }
  if (order.paymentStatus === 'Processing') throw httpError('Payment confirmation is already being processed', 409);

  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: 'Pending' },
    { $set: { paymentStatus: 'Processing' } },
    { new: true }
  );
  if (!claimed) {
    const latest = await Order.findById(order._id);
    if (latest?.paymentStatus === 'Paid') return finishPaidOrder(latest, payment);
    throw httpError('Payment confirmation is already being processed', 409);
  }

  try {
    await changeStock(claimed.items, -1);
  } catch (error) {
    claimed.paymentStatus = 'Paid';
    claimed.razorpayPaymentId = payment.id;
    claimed.status = 'Payment issue';
    claimed.statusHistory.push({ status: 'Payment issue' });
    await claimed.save();
    console.error(`Captured payment ${payment.id} needs manual order review (${claimed.id}):`, error.message);
    throw httpError('Your payment was received, but stock changed before the order could be fulfilled. Please contact the store before trying to pay again.', 409);
  }

  claimed.paymentStatus = 'Paid';
  claimed.razorpayPaymentId = payment.id;
  claimed.status = 'Placed';
  claimed.statusHistory.push({ status: 'Placed' });
  try {
    await claimed.save();
  } catch (error) {
    await changeStock(claimed.items, 1);
    await Order.updateOne(
      { _id: claimed._id, paymentStatus: 'Processing' },
      { $set: { paymentStatus: 'Pending', status: 'Awaiting payment' }, $unset: { razorpayPaymentId: 1 } }
    );
    throw error;
  }

  const user = await User.findById(claimed.user).select('email');
  if (user) await sendConfirmation(claimed, user.email);
  return claimed;
}

async function confirmCapturedPayment(order, paymentId) {
  const payment = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`);
  if (
    payment.order_id !== order.razorpayOrderId ||
    payment.status !== 'captured' ||
    payment.currency !== 'INR' ||
    payment.amount !== Math.round(order.total * 100)
  ) {
    throw httpError('Razorpay has not confirmed the full payment for this order', 409);
  }
  return finishPaidOrder(order, payment);
}

router.get('/payment-config', (_req, res) =>
  res.json({ razorpayEnabled: razorpayEnabled(), keyId: razorpayEnabled() ? process.env.RAZORPAY_KEY_ID : null })
);

// Prices are loaded from MongoDB; client-submitted prices are never trusted.
router.post('/', protect, async (req, res) => {
  const { lines, total } = await getOrderLines(req.body.items);
  const address = getAddress(req.body.address);

  if (req.body.paymentMethod === 'razorpay') {
    if (!razorpayEnabled()) throw httpError('Online payments are not configured yet. Please use cash on delivery.', 503);
    const order = await Order.create({
      user: req.user._id,
      items: lines,
      address,
      total,
      paymentMethod: 'Razorpay',
      paymentStatus: 'Pending',
      status: 'Awaiting payment',
      statusHistory: [{ status: 'Awaiting payment' }],
    });
    try {
      const paymentOrder = await razorpayRequest('/orders', {
        method: 'POST',
        body: { amount: Math.round(total * 100), currency: 'INR', receipt: order.id },
      });
      order.razorpayOrderId = paymentOrder.id;
      await order.save();
      return res.status(201).json({
        orderId: order.id,
        keyId: process.env.RAZORPAY_KEY_ID,
        razorpayOrderId: paymentOrder.id,
        amount: paymentOrder.amount,
        currency: paymentOrder.currency,
      });
    } catch (error) {
      await Order.deleteOne({ _id: order._id });
      throw error;
    }
  }

  if (req.body.paymentMethod && req.body.paymentMethod !== 'cod') {
    throw httpError('Choose a supported payment method');
  }

  await changeStock(lines, -1);
  let order;
  try {
    order = await Order.create({
      user: req.user._id,
      items: lines,
      address,
      total,
      paymentMethod: 'Cash on delivery',
      paymentStatus: 'Pending',
      status: 'Placed',
      statusHistory: [{ status: 'Placed' }],
    });
  } catch (error) {
    await changeStock(lines, 1);
    throw error;
  }
  await sendConfirmation(order, req.user.email);
  res.status(201).json(order);
});

router.post('/:id/verify-payment', protect, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) throw httpError('Order not found', 404);
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order || order.paymentMethod !== 'Razorpay' || !order.razorpayOrderId) {
    throw httpError('Payment order not found', 404);
  }

  const { razorpay_payment_id: paymentId, razorpay_order_id: paymentOrderId, razorpay_signature: signature } = req.body;
  if (paymentOrderId !== order.razorpayOrderId || !paymentId || !validSignature(signature, paymentSignature(paymentOrderId, paymentId))) {
    throw httpError('Payment signature could not be verified', 400);
  }

  res.json(await confirmCapturedPayment(order, paymentId));
});

router.delete('/:id/pending-payment', protect, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) throw httpError('Order not found', 404);
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order || order.paymentMethod !== 'Razorpay' || order.paymentStatus !== 'Pending' || !order.razorpayOrderId) {
    throw httpError('This payment can no longer be cancelled', 409);
  }
  const payments = await razorpayRequest(`/orders/${encodeURIComponent(order.razorpayOrderId)}/payments`);
  const activePayment = payments.items?.some((payment) => !['failed'].includes(payment.status));
  if (activePayment) throw httpError('A payment is still processing. Please wait for confirmation.', 409);
  await Order.deleteOne({ _id: order._id, paymentStatus: 'Pending' });
  res.json({ cancelled: true });
});

router.get('/mine', protect, async (req, res) =>
  res.json(await Order.find({ user: req.user._id }).sort({ createdAt: -1 }))
);

router.get('/', protect, adminOnly, async (req, res) =>
  res.json(await Order.find().populate('user', 'name email').sort({ createdAt: -1 }))
);

router.put('/:id/status', protect, adminOnly, async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (order.status !== req.body.status) {
    if (order.statusHistory.length === 0) {
      order.statusHistory.push({ status: order.status, at: order.createdAt });
    }
    order.status = req.body.status;
    order.statusHistory.push({ status: req.body.status });
    await order.save();
  }
  res.json(order);
});

webhookRouter.post('/razorpay/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  if (!process.env.RAZORPAY_WEBHOOK_SECRET || !Buffer.isBuffer(req.body) ||
      !validSignature(signature, webhookSignature(req.body))) {
    console.error('Rejected Razorpay webhook: missing secret or invalid signature');
    return res.status(400).json({ message: 'Invalid webhook signature' });
  }

  const event = JSON.parse(req.body.toString('utf8'));
  if (event.event !== 'payment.captured') return res.json({ received: true });

  try {
    const paymentId = event.payload?.payment?.entity?.id;
    const razorpayOrderId = event.payload?.payment?.entity?.order_id;
    if (!paymentId || !razorpayOrderId) return res.status(400).json({ message: 'Payment details missing' });
    const order = await Order.findOne({ razorpayOrderId });
    if (!order) return res.status(404).json({ message: 'Order not found' });
    await confirmCapturedPayment(order, paymentId);
    res.json({ received: true });
  } catch (error) {
    console.error('Razorpay webhook processing failed:', error.message);
    res.status(error.status || 500).json({ message: error.message || 'Webhook processing failed' });
  }
});

export default router;
