# PolyHub Pro

**Polymarket 聪明钱监控看板** — 帮助用户感知预测市场热度、追踪聪明钱动向、按领域查看排行榜与归因分析。

---

## 功能概览

- **市场概览**：24h 总成交额、当前预测事件数量、情绪指标（恐慌–乐观），快速感知市场热度与情绪。
- **聪明钱正在投注（Trending）**：按 24h 成交量排序的热门事件，过滤已接近结束（价格≈1）的市场，每 2 分钟更新，支持与半小时前对比趋势。
- **四大领域看板**：政治、体育赛事预测、Crypto、套利；每个领域展示 Polymarket 官方排行榜深度数据。
- **排行榜详情**：1D/7D 收益、胜率、最近成交（标题与价格）、钱包跳转；支持按成交价格区间筛选（&lt;0.5 / 0.5~0.85 / &gt;0.85），自动隐藏价格接近 1 的成交。
- **归因分析与主攻子市场**：基于真实交易数据推断钱包的主攻子市场与策略风格，支持查看「判定逻辑」；无法推断时使用预设模板兜底。
- **主题切换**：夜间 / 白天 / 跟随系统，偏好持久化到本地。
- **界面风格**：pump.fun 式深色终端——近黑底色、青柠绿（#A3E635）强调色、胶囊 tabs 与筛选、紧凑密度；白天模式用深青柠绿同款。

---

## 快速开始

```bash
# 克隆仓库
git clone https://github.com/你的用户名/polyhub-pro.git
cd polyhub-pro

# 安装依赖（服务端在 server 目录）
cd server
npm install

# 启动服务（默认 http://localhost:3000）
npm start
```

浏览器访问 `http://localhost:3000` 即可使用。可通过环境变量 `PORT` 修改端口。

---

## 部署上线（Render）

仓库根目录已有 `render.yaml`（Render Blueprint），一键部署：

1. 打开 [Render](https://dashboard.render.com/) → New → Blueprint；
2. 选择 `Kittenyi/polyhub-pro` 仓库，确认部署；
3. 部署完成后按 Render 给出的地址访问即可。

服务监听 `$PORT`（Render 自动注入），无需任何密钥——Polymarket API 全部公开、无需 Key。免费档长时间无访问会休眠，首次打开可能需要等几十秒唤醒。

---

## 项目结构

```
polyhub-pro/
├── public/           # 前端静态资源
│   └── index.html    # 单页应用
├── server/           # 后端服务
│   ├── data/         # 数据层（排行榜、统计、Trending、分类与归因映射）
│   ├── routes/       # API 路由
│   ├── server.js     # 入口
│   └── package.json
├── README.md
└── PRD-产品需求文档.md   # 详细产品需求文档
```

---

## 数据来源

- **Polymarket Data API v2**：排行榜、成交、已平仓仓位等（2026-12-04 自 v1 迁移；v1 已下线）。
  排行榜用 `/v2/leaderboard?time_period=day|week`（1D/7D 收益），胜率走
  `/v2/positions?status=CLOSED`（`realized_pnl` 字段），持仓价值走 `/v2/value`，
  最近成交走 `/v2/trades`；v2 响应包在 `data` 信封里，分页用 cursor（无 offset）。
  有限窗口的 `pnl` 为按市价折算的权益变动净额（realized + mark moves），与 v1 的
  纯 realized 口径略有不同。
- **Polymarket Gamma API**：事件列表、24h 成交量、市场价格与状态。

数据仅用于展示与推断，不存储用户隐私；请遵守 Polymarket 与各 API 的使用条款。

注意：当 Polymarket API 不可用时，排行榜仅展示真实钱包地址与归因模板，收益/胜率/最近成交显示为 "—"，不编造任何数字（PRD 规则：「不展示虚假数字」）。

---

## 技术栈

- 前端：原生 HTML/CSS/JavaScript，无构建步骤。
- 后端：Node.js + Express；数据通过 axios 请求 Polymarket 公开 API。

---

## 文档

- [PRD-产品需求文档.md](./PRD-产品需求文档.md) — 产品定位、功能说明、用户场景与迭代方向（非技术指标）。
- [PRD-归因与主攻子市场.md](./PRD-归因与主攻子市场.md) — 归因与主攻子市场的逻辑说明与精细化方案（含实现建议）。

---

## 许可证

ISC
