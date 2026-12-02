import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import orderRoutes, { webhookRouter } from './routes/orders.js';

dotenv.config();
const app = express();
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);
const localOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3})(?::\d{1,5})?$/;
const originAllowed = (origin) =>
  allowedOrigins.includes(origin.replace(/\/$/, '')) ||
  (process.env.NODE_ENV !== 'production' && localOrigin.test(origin));

if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, 'utf8') < 32 ||
    process.env.JWT_SECRET === 'change_this_to_a_long_random_string' ||
    process.env.JWT_SECRET === 'replace_with_a_long_random_secret') {
  throw new Error('JWT_SECRET must be a private random value of at least 32 bytes.');
}
if (process.env.NODE_ENV === 'production' &&
    (!process.env.ADMIN_EMAIL || !process.env.ADMIN_ACCESS_CODE || Buffer.byteLength(process.env.ADMIN_ACCESS_CODE, 'utf8') < 24)) {
  throw new Error('Production requires ADMIN_EMAIL and a private ADMIN_ACCESS_CODE of at least 24 bytes.');
}

app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || originAllowed(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
}));
app.use('/api/orders', webhookRouter);
app.use(express.json({ limit: '16kb' }));
app.use(cookieParser());
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}));
app.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && originAllowed(origin)) return next();
  if (!origin && req.path.startsWith('/api/')) return next();
  return res.status(403).json({ message: 'Request origin is not allowed.' });
});

app.get('/', (req, res) => res.send('Haat API is running'));
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.name === 'CastError' || err.name === 'ValidationError'
    ? 400
    : Number.isInteger(err.status) && err.status >= 400 && err.status <= 599 ? err.status : 500;
  if (status >= 500) {
    console.error('Request failed:', err);
    return res.status(status).json({ message: 'Server error. Please try again later.' });
  }
  res.status(status).json({ message: err.message || 'Request failed' });
});

const PORT = process.env.PORT || 5000;
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(PORT, () => console.log(`API on port ${PORT}`));
  })
  .catch((e) => {
    console.error('MongoDB connection failed:', e.message);
    process.exit(1);
  });
