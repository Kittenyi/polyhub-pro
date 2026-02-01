/**
 * PolyHub Pro API
 * - GET /api/categories  四大领域列表
 * - GET /api/leaderboard?category=xxx  指定领域深度看板
 * - GET /api/trending  聪明钱包在关注 · Trending（每30分钟更新）
 * - POST /api/sync  手动同步最新快照
 */
const express = require('express');
const categories = require('../data/categories');
const leaderboard = require('../data/leaderboard');
const trending = require('../data/trending');
const stats = require('../data/stats');

const router = express.Router();

router.get('/stats', async (req, res) => {
  try {
    const data = await stats.getStats();
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/categories', (req, res) => {
  try {
    const lang = (req.query.lang || '').toLowerCase();
    const useEn = lang === 'en';
    const list = categories.categories.map((c) => ({
      id: c.id,
      label: useEn && c.labelEn ? c.labelEn : c.label,
      description: useEn && c.descriptionEn ? c.descriptionEn : (c.description || null),
    }));
    res.json({ categories: list });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/leaderboard', async (req, res) => {
  const category = req.query.category || 'politics';
  const lang = (req.query.lang || 'zh').toLowerCase();
  const valid = ['politics', 'sports', 'crypto', 'arbitrage'];
  if (!valid.includes(category)) {
    return res.status(400).json({ error: 'Invalid category' });
  }
  try {
    let rows = await leaderboard.getLeaderboardAsync(category);
    if (lang === 'en' && Array.isArray(rows)) {
      rows = rows.map((r) => {
        const out = { ...r };
        if (r.determinationLogicEn) out.determinationLogic = r.determinationLogicEn;
        delete out.determinationLogicEn;
        return out;
      });
    } else if (Array.isArray(rows)) {
      rows = rows.map((r) => {
        const out = { ...r };
        delete out.determinationLogicEn;
        return out;
      });
    }
    res.json({ category, rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/trending', async (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.set('Pragma', 'no-cache');
  try {
    const result = await trending.getTrending();
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/sync', async (req, res) => {
  try {
    const result = await leaderboard.refreshSnapshot();
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
