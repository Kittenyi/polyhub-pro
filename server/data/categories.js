/**
 * 四大板块：政治 / Crypto / 体育赛事预测 / 套利（按策略发掘聪明钱包）
 */
module.exports = {
  categories: [
    {
      id: 'politics',
      label: '政治',
      labelEn: 'Politics',
      subMarketLabels: [
        '摇摆州',
        '总统赔率',
        '国会席位',
        '辩论表现',
        '州级选票',
        '选举人团',
        '初选结果',
        '州长选举',
      ],
      attributionTemplates: [
        '[立场中立/多空通吃] 该玩家不带立场偏差，擅长利用民调数据与真实赔率的背离进行套利；深耕摇摆州。',
        '总统大选主线交易者，偏好高流动性主流合约，擅长民调与真实赔率背离套利。',
        '州级选票与国会席位联动分析专家，多空对冲减少尾部风险。',
        '民调与盘口价差套利，在 Poll vs Market 分歧时建仓，逻辑清晰。',
        '辩论场次与舆情拐点捕捉者，短线进出，持仓周期 1–3 天。',
        '选举人团与普选票拆分市场专家，利用结构性价差做相对价值；区分大选终局与细分州选。',
        '初选与党代会议题先行者，在共识形成前建立头寸。',
        '地方选举与联邦议题联动交易，冷门市场流动性搬砖。',
      ],
    },
    {
      id: 'sports',
      label: '体育赛事预测',
      labelEn: 'Sports',
      subMarketLabels: [
        'NFL 盘口',
        'NBA 季后赛',
        '足球联赛',
        'MLB 期货',
        '跨平台套利',
        '球员数据',
        '冠军赔率',
        '赛中实时',
      ],
      attributionTemplates: [
        '[赛前抢跑型] 习惯在首发阵容公布前入场，对球队伤病信息有极强的感知力；NFL 让分盘为主。',
        'NBA 季后赛系列赛与单场联动，偏好 Yes/No 双边做市，择时领先于赔率大规模变动。',
        '足球五大联赛与杯赛赔率差套利，多平台比价后集中下注。',
        'MLB 赛季长度合约与单场短期合约价差，利用时间衰减获利。',
        '跨平台（Polymarket vs 传统博彩）瞬时价差捕捉，执行速度快。',
        '球员数据类命题（得分/篮板等）与团队结果对冲。',
        '冠军归属长期持仓与单场短线结合，控制回撤。',
        '赛中实时赔率与赛前盘口价差，高频小单积累。',
      ],
    },
    {
      id: 'crypto',
      label: 'Crypto',
      labelEn: 'Crypto',
      subMarketLabels: [
        'BTC ETF 审批',
        'ETH 升级',
        '代币解锁',
        '协议治理',
        'Layer2 扩容',
        '监管事件',
        '减半/排放',
        '交易所上币',
      ],
      attributionTemplates: [
        '代币升级与主网节点类命题专家，技术路线图与盘口价差结合。',
        'ETF 审批与监管事件博弈，在消息明朗前建仓，消息落地平仓。',
        '协议治理投票与代币价格联动，治理通过/否决双向押注。',
        'L2 与 L1 竞争叙事交易，Rollup 上线/空投相关市场。',
        '解锁与排放时间表驱动，在解锁日前后的波动率套利。',
        '监管听证会与政策预期，短线事件驱动型交易。',
        '减半与供应曲线变化，长期持仓配合短期对冲。',
        '交易所上币与下架预期，流动性迁移前布局。',
      ],
    },
    {
      id: 'arbitrage',
      label: '套利',
      labelEn: 'Arbitrage',
      description: '按不同策略发掘聪明钱包：流动性搬砖、确定性事件长尾套利、预测市场间价差等',
      descriptionEn: 'Find smart wallets by strategy: liquidity provision, event-driven arbitrage, cross-market spreads.',
      subMarketLabels: [
        '流动性搬砖',
        '确定性事件长尾套利',
        '预测市场间价差',
        '到期日错配套利',
        '结算与二级市场价差',
        '事件结果与定价滞后',
        '代理市场对价差',
        '合成价差 / 多腿套利',
      ],
      attributionTemplates: [
        '[流动性搬砖] 活跃在多个预测市场之间，利用 Polymarket 与其他平台（如 PredictIt）的价差获利；冷门市场双边挂单做市。',
        '专注确定性事件长尾合约，在结果几无悬念时吃长尾价差，胜率稳定。',
        '同命题不同平台或不同预测市场间价差，套两个市场价差为主；路径与工具并重。',
        '到期日错配（近月 vs 远月）价差交易，时间价值捕捉。',
        '结算规则与二级市场价差，在临近结算时收敛交易。',
        '事件结果与市场定价滞后，在结果已知但未结算前套利。',
        '代理市场对（如 A 通过 B 实现）价差与主市场联动。',
        '合成价差（多腿组合）与单腿市场价差，结构套利。',
      ],
    },
  ],

  /**
   * 根据 categoryId 获取该领域的归因模板池（用于动态描述注入）
   */
  getAttributionTemplates(categoryId) {
    const cat = this.categories.find((c) => c.id === categoryId);
    return cat ? cat.attributionTemplates : [];
  },

  getSubMarketLabels(categoryId) {
    const cat = this.categories.find((c) => c.id === categoryId);
    return cat ? cat.subMarketLabels : [];
  },
};
