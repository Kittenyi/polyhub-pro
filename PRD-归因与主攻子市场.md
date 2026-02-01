# PolyHub Pro — 归因分析与主攻子市场：分类逻辑说明与精细化 PRD

**文档版本**：v1.0  
**更新日期**：2026-01-30  
**适用范围**：PolyHub Pro 聪明钱监控看板

---

## 一、当前分类逻辑说明

### 1.1 主攻子市场（Sub-Market）

| 项目 | 说明 |
|------|------|
| **数据来源** | 不依赖 Polymarket 真实交易数据 |
| **赋值方式** | 按**排行榜行下标取模**：`subMarket = subMarketLabels[i % 8]` |
| **配置位置** | `server/data/categories.js` → 每个 `category` 的 `subMarketLabels` 数组（当前每领域 8 个） |
| **含义** | 仅表示「该行在列表中的位置」对应到哪个预设标签，与钱包真实交易标的无关 |

**示例**：大选套利领域下，第 0、8、16… 行显示「US Swing States」，第 1、9、17… 行显示「Presidential Odds」，以此类推。

### 1.2 归因分析（Attribution）

| 项目 | 说明 |
|------|------|
| **数据来源** | 不依赖 Polymarket 真实交易数据 |
| **赋值方式** | 按**行下标取模**：`attributionIndex = i % 8`，`attribution = attributionTemplates[attributionIndex]` |
| **配置位置** | `server/data/categories.js` → 每个 `category` 的 `attributionTemplates` 数组（当前每领域 8 条，每条 100+ 字） |
| **含义** | 仅表示「该行落在第几号归因模板」，与钱包真实策略、持仓、胜率无关 |

**示例**：第 0、8、16… 行使用「专注摇摆州赔率与民调差…」，第 1、9、17… 行使用「总统大选主线交易者…」。

### 1.3 排序与分组逻辑（与归因的关系）

- **分组**：先按 `attributionIndex`（0～7）分组，同一归因模板的行在同一组。
- **组内排序**：组内按 **1D 收益降序**。
- **组间顺序**：按「组内最大 1D 收益」降序排列，使 1D 表现最好的归因组排在最前。

因此，当前「主攻子市场」和「归因分析」都是**静态、按位置分配**的标签，**未与真实交易行为挂钩**。

---

## 二、当前逻辑的局限

1. **主攻子市场**：与用户真实下注的赛事/市场无关，无法反映「该地址主要在哪个子市场赚钱」。
2. **归因分析**：与用户真实策略、持仓、胜率无关，无法反映「该地址的真实玩法」。
3. **粒度**：每领域仅 8 种子市场标签、8 条归因模板，循环使用，区分度有限。
4. **可解释性**：用户看到的主攻子市场与归因无法从 Polymarket 链上/API 数据反推验证。

---

## 三、精细化方向与可行方案

### 3.1 主攻子市场精细化

**目标**：用「该钱包真实交易过的市场/事件」推断其主攻子市场，并映射到统一标签。

**可选数据源**（Polymarket）：

- **Trades API**（`/trades?user=0x...&limit=N`）：每笔 trade 含 `title`、`eventSlug`、`outcome` 等。
- **Closed Positions API**（`/closed-positions?user=0x...`）：已平仓市场的 `title`、`slug`、`conditionId`。
- **Gamma Events/Markets**：可用 `eventSlug` / market 的 `category`、`slug` 与我们的子市场标签做映射。

**推荐实现思路**：

1. **按钱包聚合交易标的**  
   对每个钱包拉取最近 N 笔 trades（或 closed positions），提取 `eventSlug` / `title` / market 的 category。
2. **建立「事件/市场 → 主攻子市场」映射表**  
   在 `categories.js` 或新文件 `server/data/subMarketMapping.js` 中维护：
   - 关键词/正则：如 title 含 "Trump"、"Swing" → 大选套利下的「Presidential Odds」「US Swing States」；
   - 或 Polymarket 的 `category` 枚举（POLITICS/SPORTS/CRYPTO 等）与我们的 `subMarketLabels` 的映射；
   - 或 eventSlug 前缀/白名单 → 某子市场。
3. **多数表决或权重**  
   统计该钱包在各子市场（映射后）的交易笔数或成交量，取**占比最高**的子市场作为「主攻子市场」；若无法映射则回退为当前「按行取模」逻辑。

**粒度提升**：

- 每领域将 `subMarketLabels` 从 8 个扩展到 12～16 个，并在映射表中为更多事件/市场类型分配标签。
- 例如大选套利可细分为：摇摆州、总统赔率、国会、州长、初选、辩论、选举人团、民调套利等。

### 3.2 归因分析精细化

**目标**：用「该钱包的交易行为 + 绩效」选择或生成更贴合的归因描述。

**可选数据源**：

- 同上（trades、closed positions），用于判断**交易标的与风格**（短线/长线、单边/对冲）。
- **胜率**（已有）：closed positions 的 `realizedPnl > 0` 占比。
- **最近成交**（已有）：最近一笔 trade 的 title/outcome，可辅助判断「当前在玩什么」。

**推荐实现思路**：

1. **行为规则 + 模板池**  
   - 根据「主攻子市场推断结果」缩小归因模板范围（只在该子市场对应的 2～3 条模板中选）。
   - 根据胜率、7D/1D 收益等简单规则选模板：例如胜率 > 65% 用「胜率稳定」类模板，1D 收益极高用「短线/波动套利」类模板。
2. **多维度模板池**  
   - 每领域从当前 8 条扩展到 12～16 条，并按「子市场 × 风格」做二维划分，便于按推断结果选取。
3. **可选：轻量 NLP/关键词**  
   - 用最近 N 笔 trade 的 `title`/`outcome` 做关键词匹配（如「debate」「swing」「NFL」），辅助选择归因模板或子市场。

**保持兜底**：当 API 失败或无法推断时，回退为当前「按行取模」的模板分配，保证列表仍可展示。

---

## 四、实现优先级建议

| 阶段 | 内容 | 说明 |
|------|------|------|
| **P0** | 主攻子市场：基于 Trades 的 eventSlug/title 映射 | 每个钱包拉 trades 时已可拿 eventSlug/title，增加映射表 + 多数表决即可推断主攻子市场，替换 `i % 8`。 |
| **P1** | 归因分析：按「推断出的主攻子市场」选模板 | 子市场确定后，从该子市场对应的 2～3 条归因模板中按规则（如胜率、1D）选一条，替换纯下标取模。 |
| **P2** | 扩展标签与模板数量 | 每领域 subMarketLabels 与 attributionTemplates 扩展到 12～16，并补充映射表与规则。 |
| **P3** | 引入 Closed Positions 做更稳的主攻子市场/风格推断 | 用已平仓市场的分布进一步校准主攻子市场与风格，供归因选择使用。 |

---

## 五、配置与代码位置（便于落地）

- **主攻子市场 / 归因模板配置**：`server/data/categories.js`  
  - `subMarketLabels`：主攻子市场候选列表。  
  - `attributionTemplates`：归因描述模板池。
- **当前赋值逻辑**：`server/data/leaderboard.js`  
  - `fetchPolymarketLeaderboard` 内：`subMarket: subMarkets[i % subMarkets.length]`，`attributionIndex = i % templates.length`，`attribution: templates[attributionIndex]`。
- **建议新增**：  
  - `server/data/subMarketMapping.js`：eventSlug / title / category → `subMarketLabel` 的映射与推断函数。  
  - 在 `leaderboard.js` 中，在已有 `fetchLastTradeForUser`（或扩展为「最近 N 笔 trades」）的基础上，对每个钱包调用推断函数，得到 `subMarket`；再根据 `subMarket` + 胜率/1D 选 `attribution`，写入行数据。

---

## 六、总结

- **当前逻辑**：主攻子市场与归因分析均按**行下标对 8 取模**从固定数组中取值，与真实交易无关。  
- **精细化方向**：用 Polymarket 的 **Trades / Closed Positions** 和现有**胜率、1D/7D** 数据，推断每个钱包的**主攻子市场**，再按子市场与简单规则**选择归因模板**，并适度扩展标签与模板数量。  
- **落地顺序**：先做「主攻子市场数据驱动推断」，再做「归因按子市场+规则选择」，最后扩展标签与模板并视情况引入 closed positions。

本文档可作为「归因与主攻子市场」相关需求与迭代的 PRD 依据，后续实现可在本 PRD 基础上补充接口与字段说明。
