import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const protect = async (req, res, next) => {
  const token = req.cookies?.haat_session;
  if (!token) return res.status(401).json({ message: 'Please log in first' });
  try {
    const { sub, ver, role } = jwt.verify(token, process.env.JWT_SECRET, {
      issuer: 'haat-store',
      audience: 'haat-store-users',
    });
    const id = sub;
    req.user = await User.findById(id).select('-password');
    if (!req.user || req.user.tokenVersion !== ver) return res.status(401).json({ message: 'Session expired. Please sign in again.' });
    req.authRole = role;
    next();
  } catch {
    res.status(401).json({ message: 'Session expired. Please sign in again.' });
  }
};

export const adminOnly = (req, res, next) =>
  req.authRole === 'admin' &&
  req.user?.isAdmin &&
  req.user.email === process.env.ADMIN_EMAIL?.trim().toLowerCase()
    ? next()
    : res.status(403).json({ message: 'Store owner access only' });
