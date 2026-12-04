/**
 * 深度看板数据层（Polymarket Data API v2，2026-12-04 自 v1 迁移；v1 已下线）
 * PRD 3.2 字段：Rank, 钱包/主攻子市场, 1D/7D 收益, 胜率, 最近成交回溯, 归因分析
 * PRD 3.3 多重字段映射：优先 account，备选 proxyAddress 或 name
 * 钱包地址优先使用 Polymarket 官方排行榜 API 真实地址，避免跳转到空/古早账户
 * v2 约定：响应包在 `data` 信封里，分页走 `pagination.next_cursor`（无 offset，
 * 传 offset 会 400）；字段为 snake_case；排行榜用 time_period=day|week；
 * 已平仓仓位走 /v2/positions?status=CLOSED（realized_pnl 字段）。
 */
const axios = require('axios');
const categories = require('./categories');
const { inferSubMarketAndAttribution } = require('./subMarketMapping');

const POLYMARKET_PROFILE_BASE = 'https://polymarket.com/profile';
const POLYMARKET_LEADERBOARD_API = 'https://data-api.polymarket.com/v2/leaderboard';
const POLYMARKET_TRADES_API = 'https://data-api.polymarket.com/v2/trades';
const POLYMARKET_CLOSED_POSITIONS_API = 'https://data-api.polymarket.com/v2/positions';
const POLYMARKET_VALUE_API = 'https://data-api.polymarket.com/v2/value';

const AXIOS_OPTS = { timeout: 12000, headers: { 'User-Agent': 'PolyHubPro/1.0 (https://polyhub.pro)' } };

/** v2 统一信封：payload 在 `data` 里；分页另附 `pagination.next_cursor`（null 即末页） */
function unwrapPage(res) {
  const body = res && res.data ? res.data : {};
  const rows = Array.isArray(body.data) ? body.data : [];
  const next =
    body.pagination && body.pagination.next_cursor ? body.pagination.next_cursor : null;
  return { rows, next };
}

/** 大户判定阈值：单笔成交金额 ≥ 此值（USD）视为大户 */
const WHALE_SINGLE_TRADE_USD = 1000;
/** 大户判定阈值：钱包持仓总价值 ≥ 此值（USD）视为大户 */
const WHALE_PORTFOLIO_VALUE_USD = 10000;
/** 大户判定阈值：单笔成交占该市场订单簿深度（买卖盘合计）≥ 此比例视为大户（相对池子） */
const WHALE_DEPTH_RATIO = 0.05;

const POLYMARKET_CLOB_BOOKS = 'https://clob.polymarket.com/books';

/** 领域 id 与 Polymarket API category 枚举对应 */
const CATEGORY_TO_API = {
  politics: 'POLITICS',
  sports: 'SPORTS',
  crypto: 'CRYPTO',
  arbitrage: 'OVERALL',
};

/** 地址转小写，与 Polymarket 官网 Profile URL 一致；带后缀时取前 42 字符 */
function toProfileAddress(addr) {
  if (!addr || typeof addr !== 'string') return null;
  const s = String(addr).trim().toLowerCase();
  if (!s.startsWith('0x')) return null;
  if (s.length === 42) return s;
  if (s.length > 42) return s.slice(0, 42);
  return null;
}

/**
 * 已知真实 Polymarket 活跃地址（来自官网 Leaderboard 当前排行），API 不可用时的兜底
 * 均为官网正在展示的、有真实交易数据的地址，点击不会进入 Anon 空页
 */
const REAL_WALLETS_FALLBACK = [
  '0x6a72f61820b26b1fe4d956e17b6dc2a1ea3033ee', // kch123
  '0xdc876e6873772d38716fda7f2452a78d426d7ab6', // 432614799197
  '0x006cc834cc092684f1b56626e23bedb3835c16ea',
  '0xe20a1538293903b746ffe6c4ce2d5c3c0300e469', // gopatriots
  '0xc2e7800b5af46e6093872b177b7a5e7f0563be51', // beachboy4
  '0x2005d16a84ceefa912d4e380cd32e7ff827875ea', // RN1
  '0xe90bec87d9ef430f27f9dcfe72c34b76967d5da2', // gmanas
  '0xd0b4c4c020abdc88ad9a884f999f3d8cff8ffed6', // MrSparklySimpsons
  '0x1bc0d88ca86b9049cf05d642e634836d5ddf4429',
  '0x16b29c50f2439faf627209b2ac0c7bbddaa8a881', // SeriouslySirius
  '0x507e52ef684ca2dd91f90a9d26d149dd3288beae', // GamblingIsAllYouNeed
  '0x0b9cae2b0dfe7a71c413e0604eaac1c352f87e44', // MCgenius
  '0x20d6436849f930584892730c7f96ebb2ac763856',
  '0xcd9bc2939f0dac121f6ccde59cca5e0b6a91414d', // BITCOINTO500K
  '0xb889590a2fab0c810584a660518c4c020325a430', // Ems123
  '0xee613b3fc183ee44f9da9c05f53e2da107e3debf', // sovereign2013
  '0x671f600ff36c474dbd2a6bd02c0e053104dd328c', // absolutefocus
  '0x98f7207b2461aaa89f89945ddc1f0bee628fb3e4',
  '0x589222a5124a96765443b97a3498d89ffd824ad2', // PurpleThunderBicycleMountain
  '0x12226b15662f2bb248b79b7b1f5fec25020d2aa7', // ki10fawer
];

/** 生成短地址显示（0x1234…5678），带后缀的地址只对前 42 字符缩写 */
function shortAddress(addr) {
  if (!addr || typeof addr !== 'string') return '—';
  const s = String(addr).trim();
  const base = s.length > 42 && s.startsWith('0x') ? s.slice(0, 42) : s;
  if (base.length <= 14) return base;
  return base.slice(0, 6) + '…' + base.slice(-4);
}

/**
 * 解析原始记录，得到展示用钱包标识（杜绝 undefined）
 * 优先级：account > proxyAddress > name
 */
function resolveWallet(row) {
  const account = row.account ?? row.wallet ?? row.address;
  const proxy = row.proxyAddress ?? row.proxy;
  const name = row.name ?? row.username;
  const raw = account ?? proxy ?? name;
  if (raw != null && String(raw).trim() !== '') return String(raw).trim();
  return null;
}

/**
 * 为单条记录补充展示字段与归因
 */
function normalizeRow(row, index, categoryId) {
  const wallet = resolveWallet(row);
  const templates = categories.getAttributionTemplates(categoryId);
  const subMarkets = categories.getSubMarketLabels(categoryId);
  const attribution =
    row.attribution &&
    String(row.attribution).trim() !== ''
      ? row.attribution
      : templates[index % templates.length];
  const subMarket =
    row.subMarket && String(row.subMarket).trim() !== ''
      ? row.subMarket
      : subMarkets[index % subMarkets.length];

  const profileAddr = wallet ? toProfileAddress(wallet) : null;
  const rawName = row.username ?? row.userName ?? row.name;
  const userName = rawName && String(rawName).trim() !== '' ? String(rawName).trim() : null;
  return {
    rank: index + 1,
    wallet: wallet || '—',
    walletShort: wallet ? shortAddress(wallet) : '—',
    userName: userName || null,
    walletLink: profileAddr ? `${POLYMARKET_PROFILE_BASE}/${profileAddr}` : null,
    subMarket,
    pnl1d: row.pnl1d != null ? Number(row.pnl1d) : null,
    pnl7d: row.pnl7d != null ? Number(row.pnl7d) : null,
    winRate: row.winRate != null ? Number(row.winRate) : null,
    lastTrade: row.lastTrade && String(row.lastTrade).trim() !== '' ? String(row.lastTrade).trim() : '—',
    lastTradeTime: row.lastTradeTime ?? row.lastTradeAt ?? '—',
    lastTradeUrl: row.lastTradeUrl && String(row.lastTradeUrl).trim() !== '' ? String(row.lastTradeUrl).trim() : null,
    lastTradePrice: row.lastTradePrice != null && !Number.isNaN(Number(row.lastTradePrice)) ? Number(row.lastTradePrice) : null,
    lastTradeAmountUsd: row.lastTradeAmountUsd != null && !Number.isNaN(Number(row.lastTradeAmountUsd)) ? Number(row.lastTradeAmountUsd) : null,
    portfolioValueUsd: row.portfolioValueUsd != null && !Number.isNaN(Number(row.portfolioValueUsd)) ? Number(row.portfolioValueUsd) : null,
    isWhale: !!row.isWhale,
    whaleReason: row.whaleReason && String(row.whaleReason).trim() !== '' ? String(row.whaleReason).trim() : null,
    attribution: attribution || '—',
    primaryTag: row.primaryTag && String(row.primaryTag).trim() !== '' ? String(row.primaryTag).trim() : null,
    determinationLogic: row.determinationLogic && typeof row.determinationLogic === 'object' ? row.determinationLogic : null,
    determinationLogicEn: row.determinationLogicEn && typeof row.determinationLogicEn === 'object' ? row.determinationLogicEn : null,
  };
}

const POLYMARKET_EVENT_BASE = 'https://polymarket.com/event';

/** 拉取某用户最近 N 笔成交：用于最近成交展示 + 主攻子市场/归因推断（真实交易数据） */
const TRADES_FOR_INFERENCE_LIMIT = 30;

/** 判断是否为有效的预测市场成交价（0–1 或 0–100 需兼容） */
function parseTradePrice(t) {
  if (t == null) return null;
  const p = t.price != null ? Number(t.price) : null;
  if (p == null || Number.isNaN(p)) return null;
  if (p > 0 && p <= 1) return p;
  if (p > 1 && p <= 100) return p / 100;
  return null;
}

/** v2 成交行 → 推断逻辑用的字段形状（与 v1 行兼容）。
 * 注意 v2 的 `name` 是钱包的展示名（不是市场名），不能进关键词匹配，
 * 故不带过来；`size` 与 v1 一样是份额数，USD 金额 = size × price；
 * `timestamp` 为 epoch 秒，下游按 <1e12 判秒/毫秒换算。 */
function normalizeTradeV2(t) {
  if (!t) return t;
  return {
    title: t.title || '',
    eventSlug: t.event_slug || '',
    slug: t.slug || '',
    outcome: t.outcome || '',
    price: t.price,
    size: t.size,
    timestamp: t.timestamp,
    asset: t.token_id || null,
    condition: t.condition_id || null,
    side: t.side || null,
  };
}

async function fetchTradesForUser(addr, limit = TRADES_FOR_INFERENCE_LIMIT) {
  try {
    const res = await axios.get(POLYMARKET_TRADES_API, {
      params: { user: addr, limit },
      ...AXIOS_OPTS,
    });
    const list = unwrapPage(res).rows.map(normalizeTradeV2);
    let t = null;
    let priceNum = null;
    for (let i = 0; i < list.length; i++) {
      const candidate = list[i];
      const p = parseTradePrice(candidate);
      if (p != null && p > 0) {
        t = candidate;
        priceNum = p;
        break;
      }
    }
    if (!t) t = list[0];
    if (t && priceNum == null) priceNum = parseTradePrice(t);

    let lastTrade = null;
    let lastTradeTime = null;
    let lastTradeUrl = null;
    let lastTradePrice = null;
    let lastTradeAmountUsd = null;
    let lastTradeTokenId = null;
    if (t) {
      const title = t.title || t.slug || t.outcome || '—';
      const price = priceNum != null && priceNum > 0 ? priceNum.toFixed(2) : '—';
      const sizeNum = t.size != null ? Number(t.size) : null;
      if (sizeNum != null && !Number.isNaN(sizeNum) && priceNum != null && priceNum > 0) {
        lastTradeAmountUsd = sizeNum * priceNum;
      }
      lastTrade = `${title} @ ${price}`;
      lastTradePrice = priceNum != null && priceNum > 0 ? priceNum : null;
      lastTradeTime = t.timestamp != null ? (typeof t.timestamp === 'number' ? (t.timestamp < 1e12 ? t.timestamp * 1000 : t.timestamp) : t.timestamp) : null;
      const eventSlug = t.eventSlug || t.slug;
      lastTradeUrl = eventSlug && String(eventSlug).trim() ? `${POLYMARKET_EVENT_BASE}/${encodeURIComponent(String(eventSlug).trim())}` : null;
      if (t.asset && String(t.asset).trim()) lastTradeTokenId = String(t.asset).trim();
    }
    return {
      lastTrade,
      lastTradeTime: lastTradeTime ? new Date(lastTradeTime).toISOString() : null,
      lastTradeUrl,
      lastTradePrice,
      lastTradeAmountUsd,
      lastTradeTokenId,
      trades: list,
    };
  } catch (_) {
    return { lastTrade: null, lastTradeTime: null, lastTradeUrl: null, lastTradePrice: null, lastTradeAmountUsd: null, lastTradeTokenId: null, trades: [] };
  }
}

/** 从订单簿 bids/asks 计算深度（USD）：每档 price*size 求和（预测市场 price 0–1） */
function depthUsdFromBook(book) {
  if (!book) return null;
  let total = 0;
  const add = (levels) => {
    if (!Array.isArray(levels)) return;
    for (const l of levels) {
      const p = l.price != null ? Number(l.price) : NaN;
      const s = l.size != null ? Number(l.size) : NaN;
      if (!Number.isNaN(p) && !Number.isNaN(s) && p >= 0 && p <= 1) total += p * s;
    }
  };
  add(book.bids);
  add(book.asks);
  return total > 0 ? total : null;
}

/** 批量拉取多个 token 的订单簿深度（POST /books），返回 token_id -> depthUsd */
const CLOB_BOOKS_BATCH_SIZE = 50;

async function fetchBooksDepth(tokenIds) {
  const uniq = [...new Set((tokenIds || []).filter((id) => id && String(id).trim()))];
  if (uniq.length === 0) return {};
  const map = {};
  for (let i = 0; i < uniq.length; i += CLOB_BOOKS_BATCH_SIZE) {
    const batch = uniq.slice(i, i + CLOB_BOOKS_BATCH_SIZE).map((id) => ({ token_id: id }));
    try {
      const res = await axios.post(POLYMARKET_CLOB_BOOKS, batch, {
        ...AXIOS_OPTS,
        timeout: 10000,
        headers: { ...AXIOS_OPTS.headers, 'Content-Type': 'application/json' },
      });
      const books = Array.isArray(res.data) ? res.data : [];
      for (let j = 0; j < books.length && j < batch.length; j++) {
        const book = books[j];
        const tokenId = (book && book.asset_id) || (batch[j] && batch[j].token_id) || null;
        if (tokenId) {
          const depth = depthUsdFromBook(book);
          if (depth != null) map[tokenId] = depth;
        }
      }
    } catch (_) {
      // 单批失败不影响其余
    }
  }
  return map;
}

/** 拉取某用户持仓总价值（USD），用于大户判定（v2：{ data: { proxy_wallet, value } }） */
async function fetchUserValue(addr) {
  try {
    const res = await axios.get(POLYMARKET_VALUE_API, {
      params: { user: addr },
      ...AXIOS_OPTS,
    });
    const data = res && res.data ? res.data.data : null;
    if (data && typeof data.value === 'number' && !Number.isNaN(data.value)) return { value: data.value };
    return { value: null };
  } catch (_) {
    return { value: null };
  }
}

/** 拉取某用户已平仓仓位并计算胜率（赢 = realized_pnl > 0，基于最近 50 笔），同时返回已平仓笔数供归因证据使用
 * v2：/v2/positions?status=CLOSED&sort_by=TIMESTAMP&sort_direction=DESC，行字段 realized_pnl（USDC） */
async function fetchWinRateForUser(addr) {
  try {
    const res = await axios.get(POLYMARKET_CLOSED_POSITIONS_API, {
      params: { user: addr, status: 'CLOSED', sort_by: 'TIMESTAMP', sort_direction: 'DESC', limit: 50 },
      ...AXIOS_OPTS,
    });
    const list = unwrapPage(res).rows;
    if (list.length === 0) return { winRate: null, closedCount: 0 };
    let wins = 0;
    for (const p of list) {
      const pnl = p.realized_pnl != null ? Number(p.realized_pnl) : (p.realizedPnl != null ? Number(p.realizedPnl) : NaN);
      if (!Number.isNaN(pnl) && pnl > 0) wins += 1;
    }
    const total = list.length;
    const winRate = total > 0 ? Math.round((wins / total) * 1000) / 1000 : null;
    return { winRate, closedCount: total };
  } catch (_) {
    return { winRate: null, closedCount: 0 };
  }
}

/** 并发控制：每批 size 个 */
async function runInBatches(items, batchSize, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const results = await Promise.all(batch.map(fn));
    out.push(...results);
  }
  return out;
}

const LEADERBOARD_PAGE_SIZE = 50;
const LEADERBOARD_TARGET_COUNT = 100;

/** 合并多页排行榜结果，按 user_id 去重取前 N 个（v2 行字段 user_id；兼容旧字段名） */
function mergeLeaderboardPages(pages, maxCount) {
  const seen = new Set();
  const out = [];
  const flat = (Array.isArray(pages) ? pages : [pages]).flat();
  for (const item of flat) {
    const raw = item.user_id ?? item.proxy_wallet ?? item.proxyWallet ?? item.wallet ?? item.address;
    const a = raw && String(raw).trim() ? String(raw).trim().toLowerCase() : null;
    if (!a || !a.startsWith('0x') || a.length !== 42 || seen.has(a)) continue;
    seen.add(a);
    out.push(item);
    if (out.length >= maxCount) break;
  }
  return out;
}

/** 拉取某分类排行榜多页直到凑满 target 个（v2：cursor 分页，limit 50/页；
 * time_period 取 day|week；cursor 为不透明字符串，跟随 pagination.next_cursor） */
async function fetchLeaderboardPages(apiCategory, timePeriod, target) {
  const pages = [];
  let cursor = null;
  let guard = 0;
  while (pages.length < target && guard < 10) {
    guard += 1;
    const params = {
      category: apiCategory,
      time_period: timePeriod,
      sort_by: 'PNL',
      limit: Math.min(LEADERBOARD_PAGE_SIZE, target - pages.length),
    };
    if (cursor) params.cursor = cursor;
    try {
      const res = await axios.get(POLYMARKET_LEADERBOARD_API, { params, ...AXIOS_OPTS });
      const { rows, next } = unwrapPage(res);
      if (rows.length === 0) break;
      pages.push(...rows);
      cursor = next;
      if (!cursor) break;
    } catch (_) {
      break;
    }
  }
  return mergeLeaderboardPages(pages, target);
}

/**
 * 按归因分组、组内 1D 降序、组顺序按组内最大 1D 降序，最后赋 rank 1..n
 */
function sortByAttributionThen1D(rows, templates) {
  const n = templates.length;
  const groups = Array.from({ length: n }, () => []);
  rows.forEach((r) => {
    const idx = r.attributionIndex != null ? r.attributionIndex : 0;
    groups[idx % n].push(r);
  });
  groups.forEach((g) => g.sort((a, b) => (b.pnl1d ?? -Infinity) - (a.pnl1d ?? -Infinity)));
  const groupMax1D = groups.map((g) => Math.max(...g.map((r) => r.pnl1d ?? -Infinity), -Infinity));
  const order = groups.map((_, i) => i).sort((a, b) => groupMax1D[b] - groupMax1D[a]);
  const sorted = order.flatMap((i) => groups[i]);
  sorted.forEach((r, i) => (r.rank = i + 1));
  return sorted;
}

/**
 * 从 Polymarket 官方 API 拉取排行榜（真实钱包地址 + 真实 PnL/排名）
 * 并合并：1D 收益（time_period=day 榜）、最近成交（/v2/trades）、胜率（/v2/positions?status=CLOSED）
 * 每类扩充至 100 个地址；不足时用 OVERALL 补齐；按归因分组，组内按 1D 降序
 * 注意：v2 有限窗口的 pnl 是按市价折算的权益变动净额（realized + mark moves），
 * 与 v1 的纯 realized 口径略有不同；`all` 窗口才是 realized-only 全周期账本。
 */
async function fetchPolymarketLeaderboard(categoryId, limit = LEADERBOARD_TARGET_COUNT) {
  const apiCategory = CATEGORY_TO_API[categoryId] || 'OVERALL';

  let weekData = await fetchLeaderboardPages(apiCategory, 'week', limit);
  if (weekData.length < limit && apiCategory !== 'OVERALL') {
    const overallWeek = await fetchLeaderboardPages('OVERALL', 'week', limit);
    weekData = mergeLeaderboardPages([weekData, overallWeek], limit);
  }

  if (weekData.length === 0) return null;

  const pnl1dByAddr = Object.create(null);
  try {
    const dayCategory = await fetchLeaderboardPages(apiCategory, 'day', limit);
    const dayOverall = await fetchLeaderboardPages('OVERALL', 'day', 150);
    [...dayCategory, ...dayOverall].forEach((item) => {
      const raw = item.user_id ?? item.proxy_wallet ?? item.proxyWallet ?? item.wallet ?? item.address;
      const a = raw && String(raw).trim() ? String(raw).trim().toLowerCase() : null;
      if (a && a.startsWith('0x') && a.length === 42 && item.pnl != null) pnl1dByAddr[a] = Number(item.pnl);
    });
  } catch (_) {}

  const subMarkets = categories.getSubMarketLabels(categoryId);
  const templates = categories.getAttributionTemplates(categoryId);
  const rows = weekData.map((item, i) => {
    const rawAddr = item.user_id ?? item.proxy_wallet ?? item.wallet ?? item.address ?? item.proxy;
    const addr = rawAddr && String(rawAddr).trim() ? String(rawAddr).trim().toLowerCase() : null;
    if (!addr || !addr.startsWith('0x') || addr.length !== 42) return null;
    const attributionIndex = i % templates.length;
    return {
      account: addr,
      proxyAddress: addr,
      username: item.user_name ?? item.userName,
      subMarket: subMarkets[i % subMarkets.length],
      pnl1d: pnl1dByAddr[addr] != null ? pnl1dByAddr[addr] : null,
      pnl7d: item.pnl != null ? Number(item.pnl) : null,
      winRate: null,
      lastTrade: null,
      lastTradeTime: null,
      attribution: templates[attributionIndex],
      attributionIndex,
    };
  }).filter(Boolean);

  const [tradeResults, winRateResults, valueResults] = await Promise.all([
    runInBatches(rows.map((r) => r.account), 10, (addr) => fetchTradesForUser(addr, TRADES_FOR_INFERENCE_LIMIT)),
    runInBatches(rows.map((r) => r.account), 10, fetchWinRateForUser),
    runInBatches(rows.map((r) => r.account), 10, (addr) => fetchUserValue(addr)),
  ]);

  const tokenIdsForDepth = [];
  tradeResults.forEach((tr) => {
    if (tr && tr.lastTradeTokenId && tr.lastTradeAmountUsd != null && tr.lastTradeAmountUsd > 0) {
      tokenIdsForDepth.push(tr.lastTradeTokenId);
    }
  });
  const depthByTokenId = await fetchBooksDepth(tokenIdsForDepth);

  rows.forEach((r, i) => {
    const tr = tradeResults[i];
    if (tr && (tr.lastTrade || tr.lastTradeTime)) {
      r.lastTrade = tr.lastTrade || '—';
      r.lastTradeTime = tr.lastTradeTime || '—';
      r.lastTradeUrl = tr.lastTradeUrl || null;
      r.lastTradePrice = tr.lastTradePrice != null && !Number.isNaN(Number(tr.lastTradePrice)) ? Number(tr.lastTradePrice) : null;
      r.lastTradeAmountUsd = tr.lastTradeAmountUsd != null && !Number.isNaN(Number(tr.lastTradeAmountUsd)) ? Number(tr.lastTradeAmountUsd) : null;
      r.lastTradeTokenId = tr.lastTradeTokenId && String(tr.lastTradeTokenId).trim() ? String(tr.lastTradeTokenId).trim() : null;
    } else {
      r.lastTrade = '—';
      r.lastTradeTime = '—';
      r.lastTradeUrl = null;
      r.lastTradePrice = null;
      r.lastTradeAmountUsd = null;
      r.lastTradeTokenId = null;
    }
    const valObj = valueResults[i];
    const portfolioValueUsd = valObj && typeof valObj.value === 'number' && !Number.isNaN(valObj.value) ? valObj.value : null;
    r.portfolioValueUsd = portfolioValueUsd;
    r.lastTradeDepthUsd = r.lastTradeTokenId && depthByTokenId[r.lastTradeTokenId] != null ? depthByTokenId[r.lastTradeTokenId] : null;
    const singleTradeOk = r.lastTradeAmountUsd != null && r.lastTradeAmountUsd >= WHALE_SINGLE_TRADE_USD;
    const balanceOk = r.portfolioValueUsd != null && r.portfolioValueUsd >= WHALE_PORTFOLIO_VALUE_USD;
    const depthUsd = r.lastTradeDepthUsd != null && r.lastTradeDepthUsd > 0 ? r.lastTradeDepthUsd : null;
    const depthRatioOk = depthUsd != null && r.lastTradeAmountUsd != null && r.lastTradeAmountUsd > 0 && (r.lastTradeAmountUsd / depthUsd) >= WHALE_DEPTH_RATIO;
    r.isWhaleByDepth = !!depthRatioOk;
    r.isWhale = singleTradeOk || balanceOk || depthRatioOk;
    const reasons = [];
    if (singleTradeOk) reasons.push('单笔≥$1k');
    if (balanceOk) reasons.push('持仓≥$10k');
    if (depthRatioOk) reasons.push('单笔占池≥' + Math.round(WHALE_DEPTH_RATIO * 100) + '%');
    r.whaleReason = reasons.length > 0 ? reasons.join(' · ') : null;
    const wrObj = winRateResults[i];
    const winRateVal = wrObj && typeof wrObj === 'object' && wrObj.winRate != null ? wrObj.winRate : (typeof wrObj === 'number' ? wrObj : null);
    const closedCountVal = wrObj && typeof wrObj === 'object' && wrObj.closedCount != null ? wrObj.closedCount : null;
    r.winRate = winRateVal != null && !Number.isNaN(winRateVal) ? winRateVal : null;

    // 基于真实交易数据推断主攻子市场与归因（三维度：主攻市场、策略风格、证据），中英文判定逻辑各一份
    const trades = tr && Array.isArray(tr.trades) ? tr.trades : [];
    const inferred = inferSubMarketAndAttribution(categoryId, trades, r.winRate, r.pnl1d, closedCountVal, 'zh');
    const inferredEn = inferSubMarketAndAttribution(categoryId, trades, r.winRate, r.pnl1d, closedCountVal, 'en');
    if (inferred) {
      r.subMarket = inferred.subMarket;
      r.attribution = inferred.attribution;
      r.attributionIndex = inferred.attributionIndex;
      r.determinationLogic = inferred.detail || null;
      r.determinationLogicEn = inferredEn && inferredEn.detail ? inferredEn.detail : null;
      r.primaryTag = inferred.primaryTag || null;
    } else {
      r.determinationLogic = null;
      r.determinationLogicEn = null;
    }
    // 无法推断时保持行下标取模的占位值
  });

  return sortByAttributionThen1D(rows, templates);
}

/**
 * API 与快照都不可用时的兜底：仅展示真实钱包地址与模板归因，
 * 绝不编造业绩数字。按 PRD 规则（"不展示虚假数字"），pnl1d / pnl7d /
 * winRate / lastTrade / lastTradeTime 全部置空，前端按 normalizeRow
 * 的约定显示为 "—"。地址来自 REAL_WALLETS_FALLBACK；按归因分组、
 * 组内 1D 降序，与 API 路径一致（null 收益在排序中按 -Infinity 处理）。
 */
function generateMockLeaderboard(categoryId, count = LEADERBOARD_TARGET_COUNT) {
  const subMarkets = categories.getSubMarketLabels(categoryId);
  const templates = categories.getAttributionTemplates(categoryId);
  const rows = [];
  for (let i = 0; i < count; i++) {
    const attributionIndex = i % templates.length;
    rows.push({
      account: REAL_WALLETS_FALLBACK[i % REAL_WALLETS_FALLBACK.length],
      subMarket: subMarkets[i % subMarkets.length],
      pnl1d: null,
      pnl7d: null,
      winRate: null,
      lastTrade: null,
      lastTradeTime: null,
      attribution: templates[attributionIndex],
      attributionIndex,
    });
  }
  const sorted = sortByAttributionThen1D(rows, templates);
  return sorted.map((r, i) => normalizeRow(r, i, categoryId));
}

// 内存快照：可被 /api/sync 刷新
let snapshot = {
  politics: null,
  sports: null,
  crypto: null,
  arbitrage: null,
};

function getOrCreateSnapshot(categoryId) {
  if (!snapshot[categoryId]) {
    snapshot[categoryId] = generateMockLeaderboard(categoryId);
  }
  return snapshot[categoryId];
}

/**
 * 获取指定领域的排行榜
 * 优先使用 Polymarket API 真实数据（顺序已为：按归因分组 + 组内 1D 降序）；失败时用真实地址兜底，
 * 兜底行不含任何业绩数字（显示为 "—"，见 generateMockLeaderboard）
 */
function getLeaderboard(categoryId, rawRows = null) {
  if (rawRows && Array.isArray(rawRows) && rawRows.length > 0) {
    const normalized = rawRows.map((r, i) => normalizeRow(r, i, categoryId));
    normalized.forEach((r, i) => (r.rank = i + 1));
    snapshot[categoryId] = normalized;
    return normalized;
  }
  return getOrCreateSnapshot(categoryId);
}

/**
 * 异步获取排行榜：先请求 Polymarket API，成功则用真实地址与 PnL，失败则用真实地址兜底
 */
async function getLeaderboardAsync(categoryId) {
  try {
    const raw = await fetchPolymarketLeaderboard(categoryId);
    if (raw && raw.length > 0) {
      return getLeaderboard(categoryId, raw);
    }
  } catch (err) {
    console.warn('[leaderboard] Polymarket API failed, using fallback:', err.message);
  }
  return getLeaderboard(categoryId);
}

/**
 * 手动同步：先拉取 Polymarket API 更新各领域，再刷新快照
 */
async function refreshSnapshot() {
  snapshot = { politics: null, sports: null, crypto: null, arbitrage: null };
  for (const id of ['politics', 'sports', 'crypto', 'arbitrage']) {
    try {
      const raw = await fetchPolymarketLeaderboard(id);
      if (raw && raw.length > 0) {
        getLeaderboard(id, raw);
        continue;
      }
    } catch (e) {
      console.warn('[leaderboard] refresh failed for', id, e.message);
    }
    getOrCreateSnapshot(id);
  }
  return { ok: true, at: new Date().toISOString() };
}

module.exports = {
  getLeaderboard,
  getLeaderboardAsync,
  refreshSnapshot,
  normalizeRow,
  resolveWallet,
  REAL_WALLETS_FALLBACK,
  POLYMARKET_PROFILE_BASE,
};
