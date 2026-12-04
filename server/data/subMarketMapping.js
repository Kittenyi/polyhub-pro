/**
 * PolyHub Pro 自动化归因文案库
 * 三维度模块化拼接：【核心风格】+【实战表现】+【风险偏好】
 * 由交易频次、持仓时间、胜率、ROI、成交区间与下注分布驱动
 */
const categories = require('./categories');

/** 1. 核心风格模块（由交易频次与持仓时间驱动） */
const CORE_STYLE = {
  band: { tag: '波段大师', tagEn: 'Swing', desc: '不参与最终结果博弈，擅长捕捉赔率剧烈波动的差价，操作极具敏锐度。', condition: (closedRatio) => closedRatio != null && closedRatio >= 0.8 },
  longterm: { tag: '坚定长线', tagEn: 'Long-term', desc: '倾向于基于逻辑进行长线博弈，对事件最终结果有极强的信念，不被短期波动干扰。', condition: (closedRatio) => closedRatio != null && closedRatio <= 0.2 },
  newsfast: { tag: '消息快手', tagEn: 'News Fast', desc: '情报驱动型选手，对现实世界新闻的反应速度极快，擅长在赔率重塑前抢跑。', condition: () => false },
  deep: { tag: '深度埋伏', tagEn: 'Deep Value', desc: '高倍率捕猎者，专门在事件早期或极低概率区间建仓，追求以小博大的赔率红利。', condition: (avgPrice) => avgPrice != null && avgPrice < 0.15 },
  neutral: { tag: '', tagEn: '', desc: '', condition: () => true },
};

/** 2. 实战表现模块（由胜率与 ROI 驱动） */
const PRACTICAL_PERFORMANCE = {
  highWin: { tag: '高胜率专家', tagEn: 'High Win Rate', desc: '在该领域拥有惊人的判断力，胜率极高，其持仓方向通常具有风向标意义。', condition: (winRate) => winRate != null && winRate > 0.75 },
  pnLRatio: { tag: '盈亏比之王', tagEn: 'PnL Ratio', desc: '典型的非对称博弈者，允许小额试错，通过捕捉极端黑马事件实现资产跳跃。', condition: (winRate, pnl1d) => pnl1d != null && pnl1d > 0 && winRate != null && winRate < 0.55 },
  compound: { tag: '复利收割机', tagEn: 'Compound', desc: '执行纪律严明，不追求单笔暴利，靠稳定的盈利概率在预测市场中进行长线收割。', condition: (winRate) => winRate != null && winRate >= 0.55 && winRate <= 0.7 },
  sniper: { tag: '精准狙击手', tagEn: 'Sniper', desc: '出手次数极少，但每逢重注必有斩获，属于「看准了才开火」的冷静型玩家。', condition: (winRate, totalTrades) => totalTrades != null && totalTrades <= 10 && winRate != null && winRate >= 0.65 },
  neutral: { tag: '', tagEn: '', desc: '', condition: () => true },
};

/** 3. 风险偏好模块（由成交区间与下注分布驱动） */
const RISK_PREFERENCE = {
  certainty: { tag: '确定性追求者', tagEn: 'Certainty Seeker', desc: '风险厌恶型，偏好在局势明朗后买入确定性，利用大资金换取低风险的稳定回报。', condition: (highPriceRatio) => highPriceRatio != null && highPriceRatio >= 0.6 },
  hedge: { tag: '对冲平衡者', tagEn: 'Hedge', desc: '擅长利用市场分歧进行动态对冲，锁定利润或最小化风险，策略极其稳健。', condition: () => false },
  longsShort: { tag: '多空通吃', tagEn: 'Long/Short', desc: '立场中立，不带主观偏见，纯粹基于数据与赔率的背离进行理性下注。', condition: (avgPrice) => avgPrice != null && avgPrice >= 0.35 && avgPrice <= 0.75 },
  neutral: { tag: '', tagEn: '', desc: '', condition: () => true },
};

/** 主攻子市场归因文案（基于合约属性/词云匹配后的主攻方向） */
const MAIN_MARKET_ATTRIBUTION_BY_CATEGORY = {
  politics: {
    default: '深耕美国大选细节，尤其在摇摆州民调波动中有较高的预测准确率。',
    bySubIndex: {
      0: '深耕美国大选细节，尤其在摇摆州民调波动中有极高的预测准确率。',
      1: '总统大选主线交易者，偏好高流动性主流合约，擅长民调与真实赔率背离套利。',
      2: '国会席位与州级选票联动分析，多空对冲减少尾部风险。',
      3: '辩论场次与舆情拐点捕捉者，短线进出，持仓周期 1–3 天。',
    },
  },
  sports: {
    default: '专注体育赛事让分盘，其投注时机通常领先于赔率大规模变动。',
    bySubIndex: {
      0: 'NFL 主客场与伤病信息驱动，善于在开赛前 24h 捕捉水位差。',
      1: 'NBA 季后赛系列赛与单场联动，偏好 Yes/No 双边做市。',
      2: '足球五大联赛与杯赛赔率差套利，多平台比价后集中下注。',
      3: '赛前抢跑型：习惯在首发阵容公布前入场，对球队伤病信息有极强的感知力。',
    },
  },
  crypto: {
    default: '紧盯加密货币政策与宏观趋势，擅长博弈监管审批类事件。',
    bySubIndex: {
      0: 'BTC ETF 与 SEC 审批博弈，在消息明朗前建仓、消息落地平仓。',
      1: 'ETH 升级与主网节点类命题，技术路线图与盘口价差结合。',
      2: '代币解锁与排放时间表驱动，在解锁日前后的波动率套利。',
      3: '监管听证会与政策预期，短线事件驱动型交易。',
    },
  },
  arbitrage: {
    default: '活跃在多个预测市场之间，利用 Polymarket 与其他平台（如 PredictIt）的价差获利。',
    bySubIndex: {
      0: '流动性搬砖：冷门市场双边挂单做市，利用买卖价差与流动性缺口获利。',
      1: '确定性事件长尾套利：在结果几无悬念时吃长尾价差，胜率稳定。',
      2: '预测市场间价差：同命题不同平台价差，套两个市场价差为主。',
    },
  },
};

const KEYWORDS_BY_CATEGORY = {
  politics: [
    { subIndex: 0, keywords: ['swing', 'pa ', 'ga ', 'mi ', 'wisconsin', 'arizona', 'nevada', 'battleground', 'polls'] },
    { subIndex: 1, keywords: ['trump', 'biden', 'president', 'presidential', 'white house', 'election winner'] },
    { subIndex: 2, keywords: ['senate', 'congress', 'house', 'seat', 'republican', 'democrat'] },
    { subIndex: 3, keywords: ['debate', 'debates'] },
    { subIndex: 4, keywords: ['state', 'ballot', 'vote', 'electoral', 'governor'] },
    { subIndex: 5, keywords: ['electoral college', 'ec', 'ev ', 'electors'] },
    { subIndex: 6, keywords: ['primary', 'nominee', 'gop', 'dnc', 'convention'] },
    { subIndex: 7, keywords: ['governor', 'gubernatorial', 'state race'] },
  ],
  sports: [
    { subIndex: 0, keywords: ['nfl', 'super bowl', 'chiefs', 'ravens', 'bills', '49ers', 'handicap'] },
    { subIndex: 1, keywords: ['nba', 'lakers', 'celtics', 'playoffs', 'finals'] },
    { subIndex: 2, keywords: ['soccer', 'football', 'uefa', 'premier', 'laliga', 'champions league', 'fifa'] },
    { subIndex: 3, keywords: ['mlb', 'world series', 'baseball'] },
    { subIndex: 4, keywords: ['arb', 'spread', 'odds', 'vs ', ' vs'] },
    { subIndex: 5, keywords: ['player', 'mvp', 'points', 'yards', 'touchdown'] },
    { subIndex: 6, keywords: ['championship', 'champion', 'winner', 'title'] },
    { subIndex: 7, keywords: ['live', 'halftime', 'quarter', 'inning'] },
  ],
  crypto: [
    { subIndex: 0, keywords: ['btc', 'bitcoin', 'etf', 'sec', 'price'] },
    { subIndex: 1, keywords: ['eth', 'ethereum', 'upgrade', 'merge', 'pos'] },
    { subIndex: 2, keywords: ['unlock', 'vesting', 'token'] },
    { subIndex: 3, keywords: ['governance', 'vote', 'dao', 'proposal'] },
    { subIndex: 4, keywords: ['layer2', 'l2', 'rollup', 'arbitrum', 'optimism', 'base', 'stark'] },
    { subIndex: 5, keywords: ['regulation', 'cfdc', 'crypto law'] },
    { subIndex: 6, keywords: ['halving', 'halve', 'emission', 'supply'] },
    { subIndex: 7, keywords: ['exchange', 'listing', 'binance', 'coinbase'] },
  ],
  arbitrage: [
    { subIndex: 0, keywords: ['liquidity', 'book', 'order', 'thin', 'bid', 'ask', 'market maker', '做市', '搬砖'] },
    { subIndex: 1, keywords: ['certain', 'lock', 'sure', 'long tail', 'long-tail', '99%', '98%', 'high prob', 'near-certain', '确定性', '长尾'] },
    { subIndex: 2, keywords: ['spread', 'arb', 'cross-market', 'cross market', '价差', 'different platform', 'polymarket vs', 'vs kalshi', 'predictit'] },
    { subIndex: 3, keywords: ['expir', 'expiry', 'date', 'maturity', '到期', 'near-term', 'far-term'] },
    { subIndex: 4, keywords: ['resolve', 'settle', '结算', 'secondary', '二级'] },
    { subIndex: 5, keywords: ['resolution', 'result', 'outcome', '定价滞后', 'known result'] },
    { subIndex: 6, keywords: ['proxy', 'pair', '代理', 'conditional'] },
    { subIndex: 7, keywords: ['synthetic', 'leg', 'multi-leg', '多腿', 'combo', 'structure'] },
  ],
};

function normalizeText(s) {
  if (s == null || typeof s !== 'string') return '';
  return s.toLowerCase().trim();
}

/** 从 trades 计算特征：平均入场价、低价/高价占比、样本交易 */
function computeTradeFeatures(trades) {
  if (!Array.isArray(trades) || trades.length === 0) {
    return { avgPrice: null, lowPriceRatio: null, highPriceRatio: null, sampleTrade: null, totalTrades: 0 };
  }
  const prices = [];
  let lowCount = 0;
  let highCount = 0;
  let sampleTrade = null;
  for (const t of trades) {
    const p = t.price != null ? Number(t.price) : NaN;
    if (!Number.isNaN(p) && p >= 0 && p <= 1) {
      prices.push(p);
      if (p < 0.2) lowCount += 1;
      if (p > 0.8) highCount += 1;
      if (!sampleTrade || (p >= 0.2 && p <= 0.7)) sampleTrade = { title: t.title || t.name || t.outcome || '—', price: p, eventSlug: t.eventSlug || t.slug };
    }
  }
  if (!sampleTrade && trades[0]) {
    const t = trades[0];
    sampleTrade = { title: t.title || t.name || t.outcome || '—', price: t.price != null ? Number(t.price) : null, eventSlug: t.eventSlug || t.slug };
  }
  const n = prices.length;
  const avgPrice = n > 0 ? prices.reduce((a, b) => a + b, 0) / n : null;
  const lowPriceRatio = n > 0 ? lowCount / n : null;
  const highPriceRatio = n > 0 ? highCount / n : null;
  return { avgPrice, lowPriceRatio, highPriceRatio, sampleTrade, totalTrades: trades.length };
}

/** 核心风格：优先深度埋伏(avg<0.15)、波段(closedRatio>=0.8)、坚定长线(closedRatio<=0.2) */
function pickCoreStyle(features, closedCount) {
  const { avgPrice, totalTrades } = features;
  const closedRatio = totalTrades > 0 && closedCount != null ? Math.min(1, closedCount / totalTrades) : null;
  if (CORE_STYLE.deep.condition(avgPrice)) return CORE_STYLE.deep;
  if (CORE_STYLE.band.condition(closedRatio)) return CORE_STYLE.band;
  if (CORE_STYLE.longterm.condition(closedRatio)) return CORE_STYLE.longterm;
  return CORE_STYLE.neutral;
}

/** 实战表现：高胜率>75%、盈亏比之王(胜率低但pnl正)、复利60%左右、精准狙击(交易少且胜率高) */
function pickPracticalPerformance(winRate, pnl1d, totalTrades) {
  if (PRACTICAL_PERFORMANCE.highWin.condition(winRate)) return PRACTICAL_PERFORMANCE.highWin;
  if (PRACTICAL_PERFORMANCE.sniper.condition(winRate, totalTrades)) return PRACTICAL_PERFORMANCE.sniper;
  if (PRACTICAL_PERFORMANCE.pnLRatio.condition(winRate, pnl1d)) return PRACTICAL_PERFORMANCE.pnLRatio;
  if (PRACTICAL_PERFORMANCE.compound.condition(winRate)) return PRACTICAL_PERFORMANCE.compound;
  return PRACTICAL_PERFORMANCE.neutral;
}

/** 风险偏好：成交集中在>0.8→确定性追求者；0.35~0.75→多空通吃 */
function pickRiskPreference(features) {
  const { highPriceRatio, avgPrice } = features;
  if (RISK_PREFERENCE.certainty.condition(highPriceRatio)) return RISK_PREFERENCE.certainty;
  if (RISK_PREFERENCE.longsShort.condition(avgPrice)) return RISK_PREFERENCE.longsShort;
  return RISK_PREFERENCE.neutral;
}

/** 获取主攻子市场归因文案 */
function getMainMarketAttribution(categoryId, bestIndex) {
  const cat = MAIN_MARKET_ATTRIBUTION_BY_CATEGORY[categoryId];
  if (!cat) return null;
  const bySub = cat.bySubIndex && cat.bySubIndex[bestIndex] != null ? cat.bySubIndex[bestIndex] : cat.default;
  return bySub || cat.default;
}

/**
 * 拼接示例：先【风险偏好】再【实战表现】再【核心风格】，最后主攻方向；每段前加标签 [XXX]
 */
function buildAttributionText(core, practical, risk, mainMarketDesc) {
  const parts = [];
  if (risk.tag) parts.push('[' + risk.tag + '] ' + risk.desc);
  if (practical.tag) parts.push('【' + practical.tag + '】' + practical.desc);
  if (core.tag) parts.push('【' + core.tag + '】' + core.desc);
  if (mainMarketDesc) parts.push(mainMarketDesc);
  return parts.length > 0 ? parts.join(' ') : null;
}

/** 英文文案：判定逻辑证据与说明 */
const EN = {
  evidenceA: 'Evidence A',
  evidenceB: 'Evidence B',
  keyTrade: 'Key Trade',
  winRateAbove: ' (above 95% of users)',
  histWinRate: 'Historical win rate ',
  pastTrades: ' trades, focus market "',
  matchCount: '" matched ',
  times: ' times',
  closedPos: ', closed ',
  positions: ' positions',
  noPriceData: 'No price distribution data.',
  avgEntryPrice: 'Average entry price ~',
  lowProb: ' low-probability (deep value).',
  certainty: ' concentrated at >0.8 (certainty seeker).',
  band: ' band/balanced.',
  holdingStyle: ' Holding style: ',
  shortTerm: 'short-term.',
  longTerm: 'long-term.',
  inEvent: 'In "',
  enteredAt: '", entered at ',
  threeDims: 'Matched on [Core Style] + [Performance] + [Risk]: ',
  byTemplate: 'By focus market template.',
  source: 'Based on Polymarket Trades / Positions API (status=CLOSED), last 30 trades and price features.',
};

/**
 * 根据多笔交易推断主攻子市场与归因，并生成证据（Evidence）
 * @param {string} [lang='zh'] - 'en' 时返回英文证据与说明
 */
function inferSubMarketAndAttribution(categoryId, trades, winRate, pnl1d, closedCount, lang = 'zh') {
  const rules = KEYWORDS_BY_CATEGORY[categoryId];
  if (!rules || !Array.isArray(trades) || trades.length === 0) return null;

  const counts = {};
  rules.forEach((r) => (counts[r.subIndex] = 0));

  for (const t of trades) {
    const text = normalizeText(t.title || '') + ' ' + normalizeText(t.eventSlug || '') + ' ' + normalizeText(t.outcome || '') + ' ' + normalizeText(t.name || '');
    for (const r of rules) {
      if (r.keywords.some((k) => text.includes(k))) {
        counts[r.subIndex] += 1;
        break;
      }
    }
  }

  let bestIndex = 0;
  let bestCount = 0;
  for (let i = 0; i < rules.length; i++) {
    if (counts[i] > bestCount) {
      bestCount = counts[i];
      bestIndex = i;
    }
  }
  if (bestCount === 0) return null;

  const subMarketLabels = categories.getSubMarketLabels(categoryId);
  const templates = categories.getAttributionTemplates(categoryId);
  const subMarket = subMarketLabels[bestIndex];

  const features = computeTradeFeatures(trades);
  const core = pickCoreStyle(features, closedCount);
  const practical = pickPracticalPerformance(winRate, pnl1d, features.totalTrades);
  const risk = pickRiskPreference(features);
  const mainMarketDesc = getMainMarketAttribution(categoryId, bestIndex);

  let attribution = buildAttributionText(core, practical, risk, mainMarketDesc);
  if (!attribution) attribution = mainMarketDesc || (templates[bestIndex] || templates[0]);

  const closedRatio = features.totalTrades > 0 && closedCount != null ? Math.min(1, closedCount / features.totalTrades) : null;
  const holdingStyleZh = closedRatio != null ? (closedRatio >= 0.8 ? '典型短线' : closedRatio <= 0.2 ? '典型长线' : null) : null;
  const holdingStyleEn = closedRatio != null ? (closedRatio >= 0.8 ? EN.shortTerm : closedRatio <= 0.2 ? EN.longTerm : null) : null;

  const tags = [risk.tag, practical.tag, core.tag].filter(Boolean);
  const tagsEn = [risk.tagEn, practical.tagEn, core.tagEn].filter(Boolean);
  const primaryTag = risk.tag || practical.tag || core.tag || null;
  const primaryTagEn = (risk.tag && risk.tagEn) || (practical.tag && practical.tagEn) || (core.tag && core.tagEn) || null;

  const isEn = lang === 'en';
  const evidence = [];
  const winRatePct = winRate != null ? (winRate * 100).toFixed(1) : null;
  if (isEn) {
    const winRateCompare = winRate != null && winRate > 0.75 ? EN.winRateAbove : '';
    evidence.push({
      label: EN.evidenceA,
      text: (winRate != null ? EN.histWinRate + winRatePct + '%' + winRateCompare + '. ' : '') +
        'In the last ' + (features.totalTrades || 0) + EN.pastTrades + subMarket + EN.matchCount + bestCount + EN.times +
        (closedCount != null ? EN.closedPos + closedCount + EN.positions : '') + '.',
    });
  } else {
    const winRateCompare = winRate != null && winRate > 0.75 ? '（高于 95% 的用户）' : '';
    evidence.push({
      label: '证据 A',
      text: (winRate != null ? '历史胜率 ' + winRatePct + '%' + winRateCompare + '。' : '') +
        '过去 ' + (features.totalTrades || 0) + ' 笔交易中，主攻子市场「' + subMarket + '」匹配 ' + bestCount + ' 次' +
        (closedCount != null ? '，已平仓 ' + closedCount + ' 笔' : '') + '。',
    });
  }

  let evidenceB;
  if (isEn) {
    evidenceB = features.avgPrice != null
      ? EN.avgEntryPrice + (features.avgPrice * 100).toFixed(0) + '¢, '
      : EN.noPriceData;
    if (features.avgPrice != null) {
      if (features.avgPrice < 0.15) evidenceB += EN.lowProb;
      else if (features.highPriceRatio >= 0.6) evidenceB += EN.certainty;
      else evidenceB += EN.band;
      if (holdingStyleEn) evidenceB += EN.holdingStyle + holdingStyleEn;
    }
  } else {
    evidenceB = features.avgPrice != null
      ? '平均入场价格约 ' + (features.avgPrice * 100).toFixed(0) + '¢，'
      : '暂无价格分布数据。';
    if (features.avgPrice != null) {
      if (features.avgPrice < 0.15) evidenceB += '属极低概率建仓（深度埋伏）。';
      else if (features.highPriceRatio >= 0.6) evidenceB += '成交集中在 >0.8（确定性追求）。';
      else evidenceB += '属波段/多空均衡区间。';
      if (holdingStyleZh) evidenceB += ' 持仓风格属' + holdingStyleZh + '。';
    }
  }
  evidence.push({ label: isEn ? EN.evidenceB : '证据 B', text: evidenceB });

  if (features.sampleTrade && features.sampleTrade.title) {
    const st = features.sampleTrade;
    const priceStr = st.price != null ? (st.price * 100).toFixed(0) + '¢' : '—';
    const sampleTitle = st.title.length > 28 ? st.title.slice(0, 28) + '…' : st.title;
    evidence.push({
      label: isEn ? EN.keyTrade : '关键交易',
      text: isEn ? (EN.inEvent + sampleTitle + EN.enteredAt + priceStr + '.') : ('在「' + sampleTitle + '」中，于 ' + priceStr + ' 入场。'),
    });
  }

  const templateReason = isEn
    ? (tagsEn.length > 0 ? EN.threeDims + tagsEn.join(', ') + '.' : EN.byTemplate)
    : (tags.length > 0 ? '由【核心风格】+【实战表现】+【风险偏好】三维度匹配：' + tags.join('、') + '。' : '依据主攻子市场选取对应归因模板。');
  const source = isEn ? EN.source : '基于 Polymarket Trades / Positions API（status=CLOSED）最近 30 笔交易与价格特征。';
  const strategyTag = isEn ? primaryTagEn : primaryTag;

  const detail = {
    totalTrades: features.totalTrades,
    subMarket,
    matchCount: bestCount,
    countsBySubIndex: rules.map((_, i) => counts[i] || 0),
    subMarketLabels: subMarketLabels.slice(0, rules.length),
    winRate: winRate != null ? winRate : null,
    pnl1d: pnl1d != null ? pnl1d : null,
    templateReason,
    source,
    strategyTag: strategyTag || null,
    coreTag: core.tag || null,
    practicalTag: practical.tag || null,
    riskTag: risk.tag || null,
    mainMarketAttribution: mainMarketDesc || null,
    avgPrice: features.avgPrice,
    evidence,
    primaryTag,
  };

  return {
    subMarket,
    attribution,
    attributionIndex: bestIndex,
    detail,
    primaryTag,
  };
}

module.exports = { inferSubMarketAndAttribution, KEYWORDS_BY_CATEGORY };
