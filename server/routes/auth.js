import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import User from '../models/User.js';
import AuthChallenge from '../models/AuthChallenge.js';
import { protect } from '../middleware/auth.js';
import { sendSecurityCode } from '../email.js';

const router = Router();
const sessionCookie = 'haat_session';
const sessionDuration = (rememberMe) => (rememberMe ? 30 * 24 * 60 * 60 : 8 * 60 * 60);
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  path: '/',
});
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many sign-in attempts. Try again in 15 minutes.' },
});
const otpRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many code requests. Try again in an hour.' },
});
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many code attempts. Try again in 15 minutes.' },
});
const genericCodeResponse = { message: 'If that account is eligible, a code has been sent to its email address.' };
const dummyPasswordHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function validEmail(email) {
  return email.length <= 254 && emailPattern.test(email);
}

function passwordIsValid(password) {
  return typeof password === 'string' && Buffer.byteLength(password, 'utf8') >= 12 &&
    Buffer.byteLength(password, 'utf8') <= 72;
}

function codeHash(email, purpose, code) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET)
    .update(`${email}|${purpose}|${code}`)
    .digest('hex');
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function setSession(res, user, rememberMe, role = user.isAdmin ? 'admin' : 'customer') {
  const seconds = sessionDuration(rememberMe === true);
  const token = jwt.sign(
    { sub: user.id, ver: user.tokenVersion || 0, role },
    process.env.JWT_SECRET,
    { expiresIn: seconds, issuer: 'haat-store', audience: 'haat-store-users' }
  );
  res.cookie(sessionCookie, token, { ...cookieOptions(), maxAge: seconds * 1000 });
}

function publicUser(user, role) {
  return { _id: user._id, name: user.name, email: user.email, isAdmin: role === 'admin' };
}

async function deliverCode(email, purpose) {
  const recentChallenge = await AuthChallenge.findOne({ email, purpose }).select('createdAt');
  if (recentChallenge && Date.now() - recentChallenge.createdAt.getTime() < 60_000) return;

  const user = await User.findOne({ email }).select('_id isAdmin');
  if (!user || (purpose === 'login' && user.isAdmin && email !== normalizeEmail(process.env.ADMIN_EMAIL))) return;

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await AuthChallenge.findOneAndUpdate(
    { email, purpose },
    { codeHash: codeHash(email, purpose, code), attempts: 0, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const sent = await sendSecurityCode(email, code, purpose);
  if (!sent) {
    await AuthChallenge.deleteOne({ email, purpose });
    throw Object.assign(new Error('Could not send an email code. Please try again later.'), { status: 503 });
  }
}

async function requestCode(email, purpose) {
  if (!validEmail(email)) return;
  try {
    await deliverCode(email, purpose);
  } catch (error) {
    console.error(`Could not deliver ${purpose} code:`, error.message);
  }
}

async function consumeCode(email, purpose, code) {
  const challenge = await AuthChallenge.findOne({
    email,
    purpose,
    expiresAt: { $gt: new Date() },
    attempts: { $lt: 5 },
  });
  if (!challenge) return false;

  const matched = safeEqual(challenge.codeHash, codeHash(email, purpose, code));
  if (!matched) {
    await AuthChallenge.updateOne(
      { _id: challenge._id, attempts: challenge.attempts },
      { $inc: { attempts: 1 } }
    );
    return false;
  }
  const removed = await AuthChallenge.deleteOne({
    _id: challenge._id,
    codeHash: challenge.codeHash,
    attempts: { $lt: 5 },
    expiresAt: { $gt: new Date() },
  });
  return removed.deletedCount === 1;
}

router.post('/register', authLimiter, async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;
  if (!name || name.length > 100 || !validEmail(email) || !passwordIsValid(password)) {
    return res.status(400).json({ message: 'Enter your name, a valid email, and a password between 12 and 72 bytes.' });
  }
  if (email === process.env.ADMIN_EMAIL?.trim().toLowerCase()) {
    return res.status(409).json({ message: 'This email is reserved for the store owner account.' });
  }

  try {
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 12) });
    setSession(res, user, req.body.rememberMe, 'customer');
    res.status(201).json(publicUser(user, 'customer'));
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An account with this email already exists.' });
    throw error;
  }
});

router.post('/login', authLimiter, async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const ownerEmail = normalizeEmail(process.env.ADMIN_EMAIL);
  const user = validEmail(email)
    ? await User.findOne({ email }).select('+customerPassword')
    : null;
  if (user?.isAdmin && email === ownerEmail) {
    const [ownerPasswordMatches, customerPasswordMatches] = await Promise.all([
      bcrypt.compare(password, user.password),
      bcrypt.compare(password, user.customerPassword || dummyPasswordHash),
    ]);
    if (ownerPasswordMatches) return res.json({ ownerAccessRequired: true });
    if (customerPasswordMatches && user.customerPassword) {
      setSession(res, user, req.body.rememberMe, 'customer');
      return res.json(publicUser(user, 'customer'));
    }
    return res.status(401).json({ message: 'Email or password is incorrect.' });
  }

  const passwordMatches = await bcrypt.compare(password, user?.password || dummyPasswordHash);
  if (!user || user.isAdmin || !passwordMatches) {
    return res.status(401).json({ message: 'Email or password is incorrect.' });
  }
  setSession(res, user, req.body.rememberMe, 'customer');
  res.json(publicUser(user, 'customer'));
});

router.post('/admin/login', authLimiter, async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const accessCode = typeof req.body.accessCode === 'string' ? req.body.accessCode : '';
  const ownerEmail = normalizeEmail(process.env.ADMIN_EMAIL);
  const user = validEmail(email) && email === ownerEmail
    ? await User.findOne({ email, isAdmin: true })
    : null;
  const passwordMatches = await bcrypt.compare(password, user?.password || dummyPasswordHash);
  const expectedCode = process.env.ADMIN_ACCESS_CODE || '';
  const codeMatches = expectedCode.length >= 24 && safeEqual(
    crypto.createHash('sha256').update(accessCode).digest('hex'),
    crypto.createHash('sha256').update(expectedCode).digest('hex')
  );
  if (!user || !passwordMatches || !codeMatches) {
    return res.status(401).json({ message: 'Owner email, password, or private access code is incorrect.' });
  }
  setSession(res, user, req.body.rememberMe, 'admin');
  res.json(publicUser(user, 'admin'));
});

router.post('/customer-password/setup', authLimiter, async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const accessCode = typeof req.body.accessCode === 'string' ? req.body.accessCode : '';
  const customerPassword = req.body.customerPassword;
  const ownerEmail = normalizeEmail(process.env.ADMIN_EMAIL);
  if (!validEmail(email) || email !== ownerEmail || !passwordIsValid(customerPassword)) {
    return res.status(400).json({ message: 'Enter the owner email and a customer password between 12 and 72 bytes.' });
  }

  const user = await User.findOne({ email, isAdmin: true }).select('+customerPassword');
  const passwordMatches = await bcrypt.compare(password, user?.password || dummyPasswordHash);
  const expectedCode = process.env.ADMIN_ACCESS_CODE || '';
  const codeMatches = expectedCode.length >= 24 && safeEqual(
    crypto.createHash('sha256').update(accessCode).digest('hex'),
    crypto.createHash('sha256').update(expectedCode).digest('hex')
  );
  if (!user || !passwordMatches || !codeMatches) {
    return res.status(401).json({ message: 'Owner email, password, or private access code is incorrect.' });
  }
  if (await bcrypt.compare(customerPassword, user.password)) {
    return res.status(400).json({ message: 'Choose a customer password different from your owner password.' });
  }
  if (user.customerPassword) {
    return res.status(409).json({ message: 'Customer password setup has already been used. Use the verified password reset flow to change it.' });
  }

  const result = await User.updateOne(
    { _id: user._id, customerPassword: { $exists: false } },
    { $set: { customerPassword: await bcrypt.hash(customerPassword, 12) } }
  );
  if (!result.modifiedCount) {
    return res.status(409).json({ message: 'Customer password setup has already been used. Use the verified password reset flow to change it.' });
  }
  res.status(201).json({ message: 'Customer password set. Use it with your owner email to sign in as a customer.' });
});

router.post('/otp/request', otpRequestLimiter, async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!validEmail(email)) return res.json(genericCodeResponse);
  await requestCode(email, 'login');
  res.json(genericCodeResponse);
});

router.post('/otp/verify', otpVerifyLimiter, async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const code = typeof req.body.code === 'string' ? req.body.code : '';
  if (!validEmail(email) || !/^[0-9]{6}$/.test(code) || !(await consumeCode(email, 'login', code))) {
    return res.status(400).json({ message: 'The code is invalid or expired. Request a new code and try again.' });
  }
  const user = await User.findOne({ email });
  if (!user || (user.isAdmin && email !== normalizeEmail(process.env.ADMIN_EMAIL))) {
    return res.status(400).json({ message: 'The code is invalid or expired. Request a new code and try again.' });
  }
  setSession(res, user, req.body.rememberMe, 'customer');
  res.json(publicUser(user, 'customer'));
});

router.post('/password/forgot', otpRequestLimiter, async (req, res) => {
  const email = normalizeEmail(req.body.email);
  await requestCode(email, 'password-reset');
  res.json(genericCodeResponse);
});

router.post('/password/reset', otpVerifyLimiter, async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const code = typeof req.body.code === 'string' ? req.body.code : '';
  const password = req.body.password;
  if (!validEmail(email) || !/^[0-9]{6}$/.test(code) || !passwordIsValid(password)) {
    return res.status(400).json({ message: 'Enter a valid email, 6-digit code, and a password between 12 and 72 bytes.' });
  }
  const user = await User.findOne({ email });
  if (!user) {
    return res.status(400).json({ message: 'The code is invalid or expired. Request a new code and try again.' });
  }
  const isOwnerCustomerPassword = user.isAdmin && email === normalizeEmail(process.env.ADMIN_EMAIL);
  if (isOwnerCustomerPassword && await bcrypt.compare(password, user.password)) {
    return res.status(400).json({ message: 'Choose a customer password different from your owner password.' });
  }
  if (!(await consumeCode(email, 'password-reset', code))) {
    return res.status(400).json({ message: 'The code is invalid or expired. Request a new code and try again.' });
  }
  await User.findOneAndUpdate(
    { email },
    {
      $set: {
        [isOwnerCustomerPassword ? 'customerPassword' : 'password']: await bcrypt.hash(password, 12),
      },
      $inc: { tokenVersion: 1 },
    },
    { new: true }
  );
  await AuthChallenge.deleteMany({ email });
  res.json({
    message: isOwnerCustomerPassword
      ? 'Customer password updated. Your owner password is unchanged; please sign in again.'
      : 'Password updated. All signed-in sessions have been revoked; please sign in again.',
  });
});

router.post('/logout', (_req, res) => {
  res.clearCookie(sessionCookie, cookieOptions());
  res.json({ ok: true });
});

router.get('/me', protect, (req, res) => res.json(publicUser(req.user, req.authRole)));

export default router;
