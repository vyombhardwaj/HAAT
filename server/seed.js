import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './models/User.js';
import Product from './models/Product.js';

dotenv.config();
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD;
const mongoUri = process.env.MONGO_URI || '';
if (!adminEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
  throw new Error('Set ADMIN_EMAIL to a valid administrator email in server/.env before seeding.');
}
if (!adminPassword || Buffer.byteLength(adminPassword, 'utf8') < 16 || Buffer.byteLength(adminPassword, 'utf8') > 72) {
  throw new Error('Set ADMIN_PASSWORD to a unique password between 16 and 72 bytes in server/.env before seeding.');
}
if (/mongodb(?:\+srv)?:\/\/[^/]*\.mongodb\.net/i.test(mongoUri) && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
  throw new Error('Refusing to seed a remote MongoDB database without ALLOW_PRODUCTION_SEED=true.');
}

const rows = [
  // name, description, price, mrp, category, stock, rating, reviews, image ID
  ['Cotton Kurta for Men', 'Soft, breathable everyday kurta in a relaxed fit. Machine washable.', 899, 1299, 'Clothing', 40, 4.2, 1840, 'photo-1521572163474-6864f9cf17ab'],
  ['Denim Jacket, Mid Wash', 'Classic denim jacket with a structured collar and button front.', 2199, 3499, 'Clothing', 15, 4.1, 932, 'photo-1551028719-00167b16eac5'],
  ['Canvas Sneakers, Unisex', 'Lightweight sneakers with a cushioned insole and rubber sole.', 1499, 2299, 'Footwear', 30, 4.4, 5120, 'photo-1542291026-7eec264c27ff'],
  ['Leather Sandals for Men', 'Hand-stitched leather sandals that soften with wear.', 1199, 1899, 'Footwear', 25, 4.0, 760, 'photo-1608231387042-66d1773070a5'],
  ['Wireless Earbuds with Charging Case', 'Up to 20 hours of playback, touch controls and a built-in mic.', 1999, 3999, 'Electronics', 50, 4.2, 12450, 'photo-1572569511254-d8f925fe2cbb'],
  ['Power Bank 10000mAh, Fast Charging', 'Slim power bank with two USB ports and a digital display.', 1299, 1999, 'Electronics', 35, 4.5, 8230, 'photo-1609091839311-d5365f9ff1c5'],
  ['Portable Bluetooth Speaker, Waterproof', 'Deep, clear sound with 12 hours of battery life.', 2499, 4499, 'Electronics', 20, 4.3, 3390, 'photo-1608043152269-423dbba4e7e1'],
  ['Stainless Steel Water Bottle, 1 L', 'Keeps drinks cold for 24 hours or hot for 12 hours.', 549, 899, 'Home', 60, 4.6, 15200, 'photo-1602143407151-7111542de6e8'],
  ['Ceramic Coffee Mug, Set of 4', 'Hand-glazed 300 ml mugs, microwave and dishwasher safe.', 699, 1099, 'Home', 45, 4.4, 2105, 'photo-1514228742587-6b1558fcca3d'],
  ['Cotton Double Bedsheet with 2 Pillow Covers', '200 thread count cotton in a fade-resistant print.', 1099, 1799, 'Home', 28, 4.2, 4410, 'photo-1631049307264-da0ec9d70304'],
  ['Ruled Notebooks, Pack of 3 (A5)', '160 pages each, 70 GSM paper, spiral bound.', 299, 450, 'Stationery', 100, 4.5, 6780, 'photo-1531346878377-a5be20888e57'],
  ['Gel Pens, Pack of 12', 'Smooth-writing gel pens in assorted colours.', 199, 349, 'Stationery', 120, 4.3, 9020, 'photo-1583485088034-697b5bc54ccd'],
];
const products = rows.map(([name, description, price, mrp, category, stock, rating, numReviews, imageId]) => ({
  name, description, price, mrp, category, stock, rating, numReviews,
  image: `https://images.unsplash.com/${imageId}?auto=format&fit=crop&w=600&q=80`,
}));

await mongoose.connect(mongoUri);
await User.findOneAndUpdate(
  { email: adminEmail },
  {
    $set: { name: 'Store Owner', password: await bcrypt.hash(adminPassword, 12), isAdmin: true },
    $inc: { tokenVersion: 1 },
  },
  { upsert: true, new: true, setDefaultsOnInsert: true }
);
for (const product of products) {
  await Product.updateOne({ name: product.name }, { $setOnInsert: product }, { upsert: true });
}
console.log('Sample products added when missing; administrator configured. Existing orders and users were left unchanged.');
await mongoose.disconnect();
