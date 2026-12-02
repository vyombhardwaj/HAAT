import { Router } from 'express';
import Product from '../models/Product.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = Router();

router.get('/', async (req, res) => {
  const { q, category, sort } = req.query;
  const filter = {};
  if (q) filter.name = { $regex: String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  if (category) filter.category = category;
  const sorts = { low: { price: 1 }, high: { price: -1 }, new: { createdAt: -1 } };
  res.json(await Product.find(filter).sort(sorts[sort] || { createdAt: -1 }));
});

router.get('/categories', async (req, res) => res.json(await Product.distinct('category')));

router.get('/:id', async (req, res) => {
  const p = await Product.findById(req.params.id);
  if (!p) return res.status(404).json({ message: 'Product not found' });
  res.json(p);
});

router.post('/', protect, adminOnly, async (req, res) => res.status(201).json(await Product.create(req.body)));

router.put('/:id', protect, adminOnly, async (req, res) => {
  const p = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!p) return res.status(404).json({ message: 'Product not found' });
  res.json(p);
});

router.delete('/:id', protect, adminOnly, async (req, res) => {
  await Product.findByIdAndDelete(req.params.id);
  res.json({ message: 'Product deleted' });
});

export default router;
