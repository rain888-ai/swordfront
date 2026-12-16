# 《剑阵天门 · SWORDFRONT》全服同步排行榜部署指南

本项目采用与 `xiangnningm.pages.dev` 同款的 **Cloudflare Pages + Pages Functions + D1 数据库** 免费全栈架构（无需购买独立服务器，免费额度即可支撑每日十万级排行榜同步请求）。

## 一、全栈架构文件一览
- `functions/api/leaderboard.js` — `GET /api/leaderboard?tab=all|weekly&clientId=...`（总榜/本周榜 50 强、同分并列、我的排位与上一名分差）
- `functions/api/run/start.js` — `POST /api/run/start`（开局签发防篡改会话签名与北京时间周号）
- `functions/api/run/submit.js` — `POST /api/run/submit`（分段轨迹与速率防篡改核验、原子更新个人最高分、返回实时名次变化）
- `functions/api/profile.js` — `POST /api/profile`（先打后取名认领与改名同步，保留历史最高分）
- `schema.sql` — Cloudflare D1 SQLite 表结构
- `wrangler.toml` — Cloudflare Pages 与 D1 绑定配置
- `server/dev-api.mjs` — 本地联调模拟后端（运行 `node server/dev-api.mjs` 即可在本地体验完整实时同步）

## 二、3 步免费上线到 Cloudflare Pages（与朋友同款 `*.pages.dev` 域名）

### 第 1 步：创建免费 D1 数据库并建表
```bash
npx wrangler login
npx wrangler d1 create swordfront-db
# 将终端返回的 database_id 填入 wrangler.toml 的 database_id 字段后执行：
npx wrangler d1 execute swordfront-db --remote --file=./schema.sql
```

### 第 2 步：一键发布到 Cloudflare Pages
方式 A（命令行直接发布）：
```bash
npx wrangler pages deploy . --project-name=swordfront
```
方式 B（绑定 GitHub 仓库自动部署）：
1. 推送本目录到 GitHub 仓库（如 `rain888-ai/swordfront`）。
2. 在 Cloudflare Dashboard -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git** 选择该仓库（构建命令留空，输出目录填 `.`）。
3. 在项目 **Settings -> Bindings** 中添加 D1 绑定：Variable name 填 `DB`，选择 `swordfront-db`，重新部署即可自动激活 `● 实时全服` 排行榜！

### 第 3 步（可选）：如前端托管在 GitHub Pages
在 `index.html` 加载 `js/game.js` 之前添加一行配置指向已部署的 Cloudflare Pages 域名即可跨域连通：
```html
<script>window.SWORDFRONT_API_BASE = 'https://swordfront.pages.dev/api';</script>
```
