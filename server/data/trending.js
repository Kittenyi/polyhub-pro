/**
 * Polymarket 热钱板块
 * 热钱都在玩什么 = Gamma API 具体预测事件（按 24h 成交额），仅展示深度≥阈值的市场
 * 每 2 分钟拉取一次；趋势箭头对比「半小时前」24h 成交额
 */
const axios = require('axios');

const GAMMA_EVENTS_API = 'https://gamma-api.polymarket.com/events';
const POLYMARKET_EVENT_BASE = 'https://polymarket.com/event';
const TRENDING_TTL_MS = 1 * 60 * 1000;       // 1 分钟缓存，配合前端 2 分钟轮询
const TRENDING_SNAPSHOT_INTERVAL_MS = 30 * 60 * 1000; // 每 30 分钟存一次快照，用于趋势对比
const TRENDING_LIMIT = 20;
/** 24h 成交额低于此值（USD）的不展示，避免「深度只有几 k」的冷门事件 */
const TRENDING_MIN_VOLUME_USD = 10000;
/** Yes 价格 ≥ 此阈值视为「即将结束」，不再展示 */
const TRENDING_MAX_YES_PRICE = 0.98;

const AXIOS_OPTS = { timeout: 12000, headers: { 'User-Agent': 'PolyHubPro/1.0' } };

/** 取事件的 Yes 价格（主市场）：outcomePrices 第一项或 lastTradePrice，用于过滤已接近结束的市场 */
function eventYesPrice(e) {
  const markets = e.markets || [];
  const m = markets[0];
  if (!m) return null;
  let p = m.lastTradePrice != null ? Number(m.lastTradePrice) : null;
  if (p == null && m.outcomePrices) {
    const first = String(m.outcomePrices).trim().split(/\s+/)[0];
    if (first) p = Number(first);
  }
  if (p != null && !Number.isNaN(p) && p >= 0 && p <= 1) return p;
  return null;
}

let cache = { data: null, at: 0 };
/** 半小时前快照：slug -> volume，用于计算趋势箭头 */
let snapshot = { bySlug: null, at: 0 };

function formatVolume(num) {
  if (num == null || Number.isNaN(num)) return null;
  const n = Number(num);
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return n.toFixed(0);
}

async function fetchTrendingFromGamma() {
  const url = GAMMA_EVENTS_API;
  const res = await axios.get(url, {
    ...AXIOS_OPTS,
    params: {
      limit: 50,
      active: true,
      closed: false,
    },
  });
  let list = Array.isArray(res.data) ? res.data : [];
  const minVol = TRENDING_MIN_VOLUME_USD;
  list = list
    .filter((e) => e && (e.slug || e.id) && (e.title || e.ticker))
    .filter((e) => {
      const vol = e.volume24hr != null ? Number(e.volume24hr) : (e.volume != null ? Number(e.volume) : 0);
      if (vol < minVol || Number.isNaN(vol)) return false;
      const yes = eventYesPrice(e);
      if (yes != null && yes >= TRENDING_MAX_YES_PRICE) return false;
      return true;
    })
    .sort((a, b) => (b.volume24hr ?? b.volume ?? 0) - (a.volume24hr ?? a.volume ?? 0))
    .slice(0, TRENDING_LIMIT);
  return list.map((e) => {
    const slug = e.slug || (e.id != null ? String(e.id) : null);
    const title = e.title || e.ticker || '—';
    const vol = e.volume24hr != null ? e.volume24hr : e.volume;
    return {
      title,
      slug,
      volume: vol != null ? Number(vol) : null,
      volumeFmt: formatVolume(vol),
      url: slug ? `${POLYMARKET_EVENT_BASE}/${encodeURIComponent(slug)}` : null,
    };
  });
}

/** 对比半小时前 24h 成交量：1=升 -1=降 0=平/无数据 */
function trendVsSnapshot(currentVolume, slug) {
  if (currentVolume == null || Number.isNaN(currentVolume)) return 0;
  if (!snapshot.bySlug || !slug) return 0;
  const prev = snapshot.bySlug[slug];
  if (prev == null || Number.isNaN(prev)) return 0;
  const diff = Number(currentVolume) - Number(prev);
  if (diff > 0) return 1;
  if (diff < 0) return -1;
  return 0;
}

async function getTrending() {
  const now = Date.now();
  const useCache = cache.data && now - cache.at < TRENDING_TTL_MS;

  if (!useCache) {
    try {
      const data = await fetchTrendingFromGamma();
      const shouldUpdateSnapshot = !snapshot.bySlug || (now - snapshot.at >= TRENDING_SNAPSHOT_INTERVAL_MS);
      if (cache.data && shouldUpdateSnapshot) {
        const bySlug = Object.create(null);
        cache.data.forEach((item) => {
          if (item.slug && item.volume != null) bySlug[item.slug] = item.volume;
        });
        snapshot = { bySlug, at: now };
      }
      cache = { data, at: now };
    } catch (e) {
      if (!cache.data) {
        return { items: [], cachedAt: null, snapshotAt: null };
      }
    }
  }

  const items = (cache.data || []).map((item) => ({
    ...item,
    trend: trendVsSnapshot(item.volume, item.slug),
  }));

  return {
    items,
    cachedAt: cache.at ? new Date(cache.at).toISOString() : null,
    snapshotAt: snapshot.at ? new Date(snapshot.at).toISOString() : null,
  };
}

function invalidateCache() {
  cache = { data: null, at: 0 };
  snapshot = { bySlug: null, at: 0 };
}

module.exports = { getTrending, invalidateCache, TRENDING_TTL_MS };
