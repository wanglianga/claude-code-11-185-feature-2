# 听证主持端 · 双入口发布与 Source Map 离线定位

听证主持端把同一个议项组件发布到 **官方站** 与 **合作社区自托管页**：两边发行号相同、
脚本文件名相同，但同一公开异常落在不同生成位置。社区维护员拿到公开交付后，可以
**离线** 把公开异常定位回公开组件原来的语句；内部审核逻辑、专用路径和行信息仍属私有。

技术栈：React + TypeScript + Vite + Node.js（Express），Chromium（Playwright）用于实际触发异常。

## 快速开始

### 本地启动（开发/体验）

```bash
npm install                 # 安装依赖（已配置 npmmirror 源）
npm run build:entries       # 构建首次发行 R1（1.0.0），产出公开交付与私有 map
npm run server              # 启动三个入口
```

启动后访问：

| 入口 | 地址 | 说明 |
| --- | --- | --- |
| 官方站（公开） | http://127.0.0.1:8080 | 居民看议项、提意见、读获准答复 |
| 社区自托管页（公开） | http://127.0.0.1:8081 | 同上，与官方站同一次发布 |
| 主持端（内部站） | http://127.0.0.1:8082 | 主持人受理、答复、改发 |

**测试账号**：主持人 `host` / `Hearing-2026!`（居民侧无需账号）。

本地开发前端：`npm run dev`（Vite 开发服务器，默认官方站入口；
`ENTRY=community npm run dev` 为社区入口）。

### Docker 一键启动

```bash
docker compose up --build
```

镜像构建时会自动完成 `npm ci` 与首次发行构建，启动后三个端口同上。

## 本题的验证方式

```bash
# 首次验证前需安装 Chromium（用于实际触发异常）：
PLAYWRIGHT_DOWNLOAD_HOST=https://registry.npmmirror.com/-/binary/playwright npx playwright install chromium

npm run verify
```

`npm run verify` 端到端执行并逐项断言（共 18 项）：

1. **可重建**：同一发行构建两次，`assets/app.js` 字节级一致（两个入口分别校验）。
2. **两个本地 Chromium 入口实际触发同一异常**：官方站与社区站各用一个 Chromium
   实例打开同一议项（`agenda-parking-oldtown`，其听证日期 `2026-02-30` 不存在），
   异常栈均经过多个可公开的共用组件
   （`AgendaItemCard → DeadlineBadge → formatDeadlineBadge → describeHearingSchedule → parseHearingDate`）。
3. **同一异常落在不同生成位置**：如 R2 中官方站 `56:4418`、社区站 `66:4418`。
4. **实际办理申请和答复**：居民在两个入口提交意见；主持人在内部站登录、受理、
   答复并获准公示；居民在社区入口读到获准答复；主持人尝试违规答复被内部审核
   引擎拒绝并记录内部栈。
5. **改发**：主持人在内部站点击“改发”，服务端把新获准补开听证日写入共用开放
   数据源并重建两个入口，发行 R2（1.0.1）。
6. **离线定位到同一获准语句**：把两边可取得的诊断资料组装到独立目录
   `offline-env/`（不访问内部站），两条当前信号（不同生成位置）都定位到
   `approved-sources/date/hearingDate.ts:94` 的同一条获准语句。
7. **历史栈归属**：交错加入两条仅有原入口标识和生成位置的历史栈（R1 时期采集），
   诊断工具在各次发行中按“栈列与映射段首对齐距离”试配，历史栈唯一完整命中 R1，
   对到 R1 获准出处；对照实验显示同一位置错配到 R2 时无法解析。
8. **内部完整栈**：内部维护员用私有完整 map 解析同一异常，公开 map 缺失的 6 帧
   （react-dom 等）全部可解；私有资料含 `src/entries/*`、`src/private/review/*`
   等专用路径与行信息；公开交付与离线环境经全文扫描不含任何内部痕迹。
9. **指标记录**：两边资料量、共用内容量、公开调试材料累计、离线定位等待，
   汇总于 `diagnostics/metrics-report.md`。

验证结论（实际执行）：最近一次 `npm run verify` **18/18 项通过**；
公开调试材料累计 53,731 B（52.5 KiB）≤ 120 KiB；共用开放源文件 72,854 B（71.1 KiB）≈ 72 KiB；
4 条栈离线定位合计等待约 0.3 s（逐条约 28–86 ms）。
（Docker 构建未在本隔离环境执行，请以 `docker compose up --build` 实际运行为准。）

### 手动离线核对（社区维护员视角）

```bash
npm run verify                                   # 生成 offline-env/ 后
node tools/diagnose.mjs --pkg offline-env        # 离线定位全部公开栈
node tools/diagnose.mjs --pkg offline-env \
  --stacks offline-env/stacks/historical-official.json   # 单条历史栈
```

诊断工具只读取 `offline-env/` 内的公开交付（公开 map + 一套获准出处 + 公开栈），
纯本地文件解析，不访问内部站。

### 内部维护员查完整内部栈

```bash
node tools/diagnose.mjs \
  --private-map private-maps/R2/official.app.js.map \
  --stack diagnostics/stacks/R2-official.json
```

私有完整 map（`private-maps/`）含全部源码与行信息，绝不进入公开交付。

## 公开交付的隐私边界

- 公开 map 由 `tools/make-public-map.mjs` 从完整 map 裁剪：只保留获准出处
  （`shared/` 共用开放组件）的映射段，丢弃入口引导、内部源码、node_modules
  等全部未获准映射；不含 `sourcesContent`，`names` 清空。
- 获准出处（`approved-sources/`，约 72 KiB 共用开放源文件）每次发行只保留
  **一套**，官方站与社区站共用，不随入口重复。
- 内部审核逻辑在 `src/private/review/`（仅主持端内部站构建包含）；
  内部完整 map 在 `private-maps/`；两者都不进入公开交付。
- 公开调试材料（两次发行 × 两个入口的公开 map + 公开栈）累计 ≤ 120 KiB，
  以解包后的实际交付字节计算，重复文件分别计入。

## 目录结构

```
shared/            共用开放组件源码（获准公开，约 72 KiB）
  date/            听证日期组件（公开异常抛出点）、公开日历、补开日表
  agenda/          议项卡片、列表、截止日徽章、意见表单等共用组件
  content/         参与指南、公开章程、术语表等获准公开文案
src/
  main.official.tsx / main.community.tsx / main.host.tsx   三个入口
  entries/         入口专用引导代码（社区引导更长 → 生成位置不同）
  app/             居民端应用与诊断上报
  host/            主持端应用（内部站）
  private/review/  内部审核逻辑（私有，不随公开交付提供）
server/            Node.js 服务端：三个入口、API、JSON 存储、改发管线
tools/
  build-release.mjs    发布构建管线（三入口构建 + 公开交付组装 + 隐私自检）
  make-public-map.mjs  公开 map 裁剪（仅获准出处）
  capture.mjs          Chromium 双入口触发异常 + 实际办理流程
  assemble-offline.mjs 组装离线环境
  diagnose.mjs         离线定位（公开模式 / 私有模式）
  metrics.mjs          指标汇总
  run-demo.mjs         npm run verify 端到端编排
releases/<R?>/     各次发行的公开交付（generated）
private-maps/      内部完整 map（generated，私有）
offline-env/       离线核对环境（generated）
```

## 说明

- 数据存储为 `data/db.json`（演示用 JSON 文件，首次启动自动播种三个议项，
  其中 `agenda-parking-oldtown` 的听证日期为非法日期，用于触发公开异常）。
- 本演示的账号与数据仅用于隔离开发和测试，不作为生产配置。
