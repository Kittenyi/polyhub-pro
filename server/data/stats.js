/**
 * PolyHub Pro 概览统计（帮助用户感知当前市场情绪/热度）
 * - 24h 总成交额：Gamma 事件 volume24hr 汇总，反映市场热度，每小时刷新；支持较前一日增减
 * - 目前存在的预测事件数量、情绪指标：每日 8:00 刷新；支持较前一日增减
 * - 情绪指标 1-100（恐慌-乐观），基于活跃市场 Yes 价格均值
 */
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const GAMMA_EVENTS_API = 'https://gamma-api.polymarket.com/events';
const AXIOS_OPTS = { timeout: 15000, headers: { 'User-Agent': 'PolyHubPro/1.0' } };
const PREV_DAY_FILE = path.join(__dirname, 'statsPrevDay.json');

/** 缓存：24h 成交额每小时刷新，其余（事件数、情绪）每日 8:00 刷新 */
let cache = { data: null, nextRefreshAt: 0, nextVolumeRefreshAt: 0 };

const VOLUME_CACHE_TTL_MS = 60 * 60 * 1000; // 1 小时

function getNext8AM() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(8, 0, 0, 0);
  if (now >= next) next.setDate(next.getDate() + 1);
  return next.getTime();
}

/** 24h 总成交额：Gamma events 的 volume24hr 分页求和，反映当前市场热度 */
const VOLUME_PAGE_LIMIT = 100;
const VOLUME_MAX_PAGES = 20;

async function fetchVolume24h() {
  try {
    let total = 0;
    let offset = 0;
    for (let page = 0; page < VOLUME_MAX_PAGES; page++) {
      const res = await axios.get(GAMMA_EVENTS_API, {
        ...AXIOS_OPTS,
        params: { limit: VOLUME_PAGE_LIMIT, offset, closed: false },
      });
      const list = Array.isArray(res.data) ? res.data : [];
      for (const e of list) {
        const v = e.volume24hr != null ? Number(e.volume24hr) : (e.volume != null ? Number(e.volume) : NaN);
        if (!Number.isNaN(v) && v >= 0) total += v;
      }
      if (list.length < VOLUME_PAGE_LIMIT) break;
      offset += VOLUME_PAGE_LIMIT;
    }
    return total > 0 ? total : null;
  } catch (e) {
    return null;
  }
}

/** 24h 新增议题数：按 creationDate 倒序拉取，统计过去 24 小时内创建的事件（对应 Polymarket New 上新速度） */
const NEW_COUNT_PAGE_LIMIT = 100;
const NEW_COUNT_MAX_PAGES = 15;

async function fetchNewCount24h() {
  try {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    let count = 0;
    let offset = 0;
    for (let page = 0; page < NEW_COUNT_MAX_PAGES; page++) {
      const res = await axios.get(GAMMA_EVENTS_API, {
        ...AXIOS_OPTS,
        params: {
          limit: NEW_COUNT_PAGE_LIMIT,
          offset,
          closed: false,
          order: 'creationDate',
          ascending: false,
        },
      });
      const list = Array.isArray(res.data) ? res.data : [];
      let outOfRange = false;
      for (const e of list) {
        const created = e.creationDate != null ? e.creationDate : (e.createdAt != null ? e.createdAt : null);
        if (!created) {
          count += 1;
          continue;
        }
        const ts = new Date(created).getTime();
        if (ts >= cutoff) count += 1;
        else {
          outOfRange = true;
          break;
        }
      }
      if (outOfRange || list.length < NEW_COUNT_PAGE_LIMIT) break;
      offset += NEW_COUNT_PAGE_LIMIT;
    }
    return count >= 0 ? count : null;
  } catch (e) {
    return null;
  }
}

/** 当前存在的预测事件数量：Gamma events 分页计数直到取完或达到合理上限 */
const MARKETS_PAGE_LIMIT = 100;
const MARKETS_MAX_PAGES = 150;

async function fetchMarketsCount() {
  try {
    let total = 0;
    let offset = 0;
    for (let page = 0; page < MARKETS_MAX_PAGES; page++) {
      const res = await axios.get(GAMMA_EVENTS_API, {
        ...AXIOS_OPTS,
        params: { limit: MARKETS_PAGE_LIMIT, offset, closed: false },
      });
      const list = Array.isArray(res.data) ? res.data : [];
      total += list.length;
      if (list.length < MARKETS_PAGE_LIMIT) break;
      offset += MARKETS_PAGE_LIMIT;
    }
    return total > 0 ? total : null;
  } catch (e) {
    return null;
  }
}

/** 情绪指标 1-100：从活跃事件的 outcomePrices / lastTradePrice 取 Yes 价格均值，0.5=50 */
async function fetchSentiment() {
  try {
    const res = await axios.get(GAMMA_EVENTS_API, {
      ...AXIOS_OPTS,
      params: { limit: 80, active: true, closed: false },
    });
    const events = Array.isArray(res.data) ? res.data : [];
    const prices = [];
    events.forEach((ev) => {
      const markets = ev.markets || [];
      const m = markets[0];
      if (!m) return;
      let p = m.lastTradePrice != null ? Number(m.lastTradePrice) : null;
      if (p == null && m.outcomePrices) {
        const str = String(m.outcomePrices).trim().split(/\s+/)[0];
        if (str) p = Number(str);
      }
      if (p != null && !Number.isNaN(p) && p >= 0 && p <= 1) prices.push(p);
    });
    if (prices.length === 0) return 50;
    const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
    return Math.round(Math.max(1, Math.min(100, avg * 100)));
  } catch (e) {
    return 50;
  }
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function readStatsSnapshot() {
  try {
    if (fs.existsSync(PREV_DAY_FILE)) {
      const raw = fs.readFileSync(PREV_DAY_FILE, 'utf8');
      return JSON.parse(raw);
    }
  } catch (e) {}
  return null;
}

function writeStatsSnapshot(prev, curr) {
  try {
    fs.writeFileSync(PREV_DAY_FILE, JSON.stringify({ prev: prev || null, curr: curr || null }), 'utf8');
  } catch (e) {}
}

async function getStats() {
  const now = Date.now();
  const needVolume = !cache.data || now >= cache.nextVolumeRefreshAt;
  const needRest = !cache.data || now >= cache.nextRefreshAt;
  if (cache.data && !needVolume && !needRest) {
    return { ...cache.data, updatedAt: cache.updatedAt };
  }
  let volume24h = null;
  let marketsCount = null;
  let newCount24h = null;
  let sentiment = 50;
  try {
    const fetched = await Promise.all([
      needVolume || needRest ? fetchVolume24h() : Promise.resolve(cache.data?.volume24h ?? null),
      needRest ? fetchMarketsCount() : Promise.resolve(cache.data?.marketsCount ?? null),
      needRest ? fetchNewCount24h() : Promise.resolve(cache.data?.newCount24h ?? null),
      needRest ? fetchSentiment() : Promise.resolve(cache.data?.sentiment ?? 50),
    ]);
    volume24h = fetched[0] != null ? fetched[0] : (cache.data?.volume24h ?? null);
    marketsCount = fetched[1] != null ? fetched[1] : (cache.data?.marketsCount ?? null);
    newCount24h = fetched[2] != null ? fetched[2] : (cache.data?.newCount24h ?? null);
    sentiment = fetched[3] != null ? fetched[3] : (cache.data?.sentiment ?? 50);
  } catch (e) {
    volume24h = cache.data?.volume24h ?? null;
    marketsCount = cache.data?.marketsCount ?? null;
    newCount24h = cache.data?.newCount24h ?? null;
    sentiment = cache.data?.sentiment ?? 50;
  }
  let volume24hDiff = null;
  let marketsCountDiff = null;
  let newCount24hDiff = null;
  try {
    const snap = readStatsSnapshot();
    const currSnapshot = {
      ts: now,
      volume24h: volume24h != null ? volume24h : (snap && snap.curr && snap.curr.volume24h),
      marketsCount: marketsCount != null ? marketsCount : (snap && snap.curr && snap.curr.marketsCount),
      newCount24h: newCount24h != null ? newCount24h : (snap && snap.curr && snap.curr.newCount24h),
    };
    let prevForDiff = null;
    if (snap && snap.prev && typeof snap.prev.ts === 'number' && (now - snap.prev.ts) >= TWENTY_FOUR_HOURS_MS) {
      prevForDiff = snap.prev;
    } else if (snap && snap.curr && typeof snap.curr.ts === 'number' && (now - snap.curr.ts) >= TWENTY_FOUR_HOURS_MS) {
      prevForDiff = snap.curr;
    }
    if (prevForDiff) {
      if (volume24h != null && prevForDiff.volume24h != null) volume24hDiff = volume24h - prevForDiff.volume24h;
      if (marketsCount != null && prevForDiff.marketsCount != null) marketsCountDiff = marketsCount - prevForDiff.marketsCount;
      if (newCount24h != null && prevForDiff.newCount24h != null) newCount24hDiff = newCount24h - prevForDiff.newCount24h;
    }
    let newPrev = snap && snap.prev ? snap.prev : null;
    if (snap && snap.curr && typeof snap.curr.ts === 'number' && (now - snap.curr.ts) >= TWENTY_FOUR_HOURS_MS) {
      newPrev = snap.curr;
    }
    writeStatsSnapshot(newPrev, currSnapshot);
  } catch (e) {
    // 快照读写失败不影响主数据返回
  }
  cache.data = {
    volume24h: volume24h != null ? volume24h : (cache.data?.volume24h ?? null),
    volume24hDiff: volume24hDiff,
    marketsCount: marketsCount != null ? marketsCount : (cache.data?.marketsCount ?? null),
    marketsCountDiff: marketsCountDiff,
    newCount24h: newCount24h != null ? newCount24h : (cache.data?.newCount24h ?? null),
    newCount24hDiff: newCount24hDiff,
    sentiment: sentiment != null && !Number.isNaN(Number(sentiment)) ? Number(sentiment) : (cache.data?.sentiment ?? 50),
  };
  cache.updatedAt = new Date().toISOString();
  if (needVolume) cache.nextVolumeRefreshAt = now + VOLUME_CACHE_TTL_MS;
  if (needRest) cache.nextRefreshAt = getNext8AM();
  return { ...cache.data, updatedAt: cache.updatedAt };
}

module.exports = { getStats };
