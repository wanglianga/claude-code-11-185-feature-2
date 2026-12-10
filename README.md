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

镜像构建时会自动完成 `npm ci` 与首次发行构建（含本题的播音功能），启动后三个端口同上；
音频样本 WAV 随工程提供，服务启动时还会幂等确定性重建。

## 本次迭代（185-feature-2）：书面陈述可选播音与逐句许可

在原有“议项 + 意见办理 + 双入口发布”之上，为**已受理的书面陈述**增加可选播音，
核心是“**逐句授权、服务端分段发媒体、撤回即时收敛、任何入口都拿不到许可范围外的媒体**”。

### 场景与规范样本（三个可辨声标）

样本由 `tools/build-audio.mjs` 用 Node 确定性合成 16-bit/22050Hz 单声道 WAV
（无外部音频/ffmpeg 依赖），元数据唯一来源是 `server/statementFixture.mjs`：

| 陈述 | 声段 | 声标频率 | 说话人 | 公开文字 | 公开播音 |
| --- | --- | --- | --- | --- | --- |
| `stmt-binhe-written-01`（滨河路噪声听证） | 第 1 句 `seg-binhe-s1`（0.0–2.6s） | M1 523.25Hz | 林慧（陈述人） | ✅ | ❌ 未授权，仅记录员可调原录音 |
| 同上 | **第 2 句 `seg-binhe-s2`（2.9–5.5s）** | **M2 659.25Hz** | 林慧（确认后的第二句） | ✅ | ✅ **唯一授权公开播放** |
| 同上 | 接话 `seg-binhe-s3`（5.8–8.4s） | M3 783.99Hz | 赵建国（另一居民） | ✅ | ❌ 本人仅同意公开文字 |
| `stmt-garden-written-02`（花园改造，对照） | `seg-garden-g1` / `seg-garden-g2` | 880 / 1046.5Hz | 陈桂兰 | ✅ | ✅ 两句均授权（撤回隔离对照） |

公开端媒体不是“原录音加访问控制”，而是按句从完整 PCM 精确切出的**独立裁剪 WAV**
（每段 114,704 B；主样本原录音 381,510 B）。因此直接播放、拖动 Range、缓存恢复、
历史页等任何入口，在字节层面都只能落在当前授权句内，无法借偏移读到其他声段。

### 服务端许可与缓存策略（`server/`）

- `store.mjs`：书面陈述/声段/许可事件入 `data/db.json`（首次启动播种）；
  `withdrawSegment()` 只改目标句并递增陈述 `rev`，追加撤回事件，其他段落不受影响。
- 公开 API：`GET /api/statements`、`GET /api/public/statements/:id`（文字/字幕/出处/
  许可状态；`mediaUrl` 仅在“授权且未撤回”时下发）；
  `GET /api/public/segments/:id/media` 实时授权——未授权 `403 MEDIA_NOT_LICENSED`、
  已撤回 `410 CONSENT_WITHDRAWN`，支持 `Range`（206/416）与 `ETag/If-None-Match`（304）。
- 许可媒体响应头 `Cache-Control: no-store`（同意敏感数据不落地缓存）；API JSON 同样
  `no-store`；ETag 令牌含 `rev`，撤回后旧校验令牌不可能命中。
- 记录员（主持端 8082，账号 `host` / `Hearing-2026!`）：`GET /api/host/statements`、
  `GET /api/host/statements/:id/original-media`（完整原录音，Bearer 或
  `?token=` 供 `<audio>` 使用，`private, no-store`，支持 Range）、
  `POST /api/host/statements/:id/segments/:segId/withdraw`。
- 居民端 `src/app/`：`StatementSection`（逐句文字、许可徽章、出处、时间线、1.5s 轮询
  `rev` 与 `pageshow`/bfcache 重验）、`StatementAudioPlayer`（播放/暂停、可拖动进度、
  同步纯文本字幕、点击→`playing` 起播时延上报、卸载暂停）、`HistoryView`（哈希路由
  `#/history` 许可历史页，复用同一播放器与边界）。
- **字幕安全**：字幕经 `captionSafety.toPlainCaption()` 去标签/控制字符/协议伪影后，
  只作为 React 文本子节点渲染；无 `dangerouslySetInnerHTML`、无 `<track>`、无字幕请求，
  字幕内容不可能执行脚本或发起网络请求。

### 本题验证方式（独立 Chromium 实播 + 录音核对）

```bash
# 首次验证前需 Chromium（Playwright 1.65.2 对应 chromium-1255；本环境已预装于 ~/.cache/ms-playwright）：
npx playwright install chromium

npm run build:audio     # 可选：重建 server/media 样本与 manifest（服务启动也会幂等重建）
npm run verify:audio    # 重建 R1 发行 → 复位 data/db.json → 起三入口 → 独立持久化 Chromium 实测
```

`npm run verify:audio` 编排 `tools/verify-audio.mjs`，使用**独立 user-data-dir 的
持久化 Chromium** 真实点击播放，通过页面内 WebAudio `ScriptProcessor` 录下 Chromium
实际解码播放的 PCM 并回传写成 WAV，再用 `tools/audioAnalysis.mjs` 的 Goertzel 识别声标；
另起一个独立 Chromium 登录主持端调阅原录音并录音、通过 UI 执行撤回。报告与实录产物在
`diagnostics/audio-verify/`（`report.md` / `report.json` / `played-public-s2.wav` /
`played-host-original.wav` / `played-history-g2.wav`）。

**实测结论（2026-12-10 本隔离容器实际执行，`npm run verify:audio` 59/59 项通过，退出码 0）：**

- 起播：组件实测点击→`playing` **3 ms**（页面探针 51 ms），满足 900 ms 内开始；
  拖动进度条到 1.25 s，`audio.currentTime` 精确跟随。
- 公开实录音 `played-public-s2.wav`（270,380 B）：仅检出 **M2=659.25 Hz**
  （峰值 ≈0.10，检出窗约 0.15–1.05 s）；M1=523.25、M3=783.99 峰值分别仅
  0.0007 / 0.0004、无检出窗。
- 记录员端实录音 `played-host-original.wav`（811,052 B，录音时长约 9.2 s）：
  M1/M2/M3 全部检出（峰值 ≈0.101–0.104），检出窗起点约
  **0.1 / 3.0 / 5.9 s**，与样本声标位置（各段开头 0.15 s、全局 0.15/3.05/5.95 s）
  一致且有序——记录员仍可调阅获准原录音。
- 响应字节/范围：s2 全量 114,704 B 且 sha256 与裁剪文件一致；`Range: bytes=0-1023`
  →206/`bytes 0-1023/114704`/1024 B；尾段 →206/104 B；越界 →416；
  `If-None-Match` →304；s1/s3 公开媒体 →403；未知段 →404；社区入口 8081 边界与字节相同；
  原录音无令牌 →401，Bearer 与 `?token=` 均取得完整 381,510 B（sha 一致），Range 首 44 B
  为 RIFF 头。
- 网络审计：居民浏览器对媒体的全部请求只指向 `seg-binhe-s2`（及历史页的 `seg-garden-g2`）
  裁剪 URL；从未请求 `original-media`、`seg-binhe-s1`、`seg-binhe-s3`；
  无任何外部主机请求；无字幕/VTT 请求；字幕节点 `childElementCount=0`、容器内无
  `script/img/iframe`；字幕清洗单测拦截 `<img onerror>`、`<script>`、`javascript:` 向量。
- 撤回与更新等待（最后一次完整运行的真实计时）：主持端 UI 撤回花园第一句 **141 ms**
  （rev 1→2，按钮消失、花园第二句撤回按钮仍在）；API 撤回主样本第二句 HTTP **20 ms**，
  公开 API 收敛 **25 ms**，仍打开的居民详情页经 1.5 s 轮询显示撤回提示并移除播放器，
  **UI 更新等待 1258 ms**（约一个轮询周期）。
- 撤回后复查：s2 媒体 →**410**（140 B，`no-store`）；携带旧 ETag 的条件请求仍 410
  （授权判断先于缓存协商）；s1/s3 仍 403；花园 g1 →410、g2 仍 200 且 sha256 不变；
  历史页出现 `event-withdrawn-seg-binhe-s2` 撤回时间线且无 s2 播放按钮；
  在历史页重播 g2 的实录中仅 1046.5 Hz（880 Hz 峰值 0），证明撤回一句不影响其他已准段落。
- 缓存复查：媒体响应均为 `no-store`，CDP `Network.responseReceived` 显示无磁盘/内存缓存命中；
  关闭浏览器并以**同一 user-data-dir 重启独立 Chromium** 后，`#/history` 仍为撤回态，
  对同一缓存键 URL 的默认重新校验与 `cache:'force-cache'` 恢复请求均得到 **410**；
  撤回时刻之后审计中没有任何 200 的 s2 媒体响应。

> 说明：音频样本为本任务在隔离环境用代码合成的规范声标样本（非真实居民录音），
> 声标频率/时间轴与上述断言一一对应；`diagnostics/audio-verify/` 为实测产物（git 忽略）。
> Docker 镜像内只运行服务（不含 Playwright/Chromium）；音频 E2E 在宿主机执行，
> 与既有 `npm run verify` 一样需要本机 Chromium。

## 0-1 交付：双入口发布与 Source Map 离线定位（原有验证）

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
3. **同一异常落在不同生成位置**：如本次复跑 R2 中官方站 `55:4418`、社区站 `65:4418`
   （新增播音模块后行号较 0-1 基线整体前移 1 行，断言只要求两入口位置不同且可各自映射）。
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

验证结论（实际执行）：2026-12-10 在本隔离环境复跑 `npm run verify`
**18/18 项通过**（含本题新增播音功能后的代码）；R2 中同一异常生成位置为
官方站 `55:4418`、社区站 `65:4418`；公开调试材料累计 53,721 B（52.5 KiB）≤ 120 KiB；
共用开放源文件 20 个共 74,446 B（72.7 KiB，R1 获准出处 74,387 B）；
4 条栈离线定位合计等待 404.8 ms（逐条约 82–110 ms）。
本题新增的播音许可实测见上一节 `npm run verify:audio`（59/59 通过）。
（Docker 构建未在本隔离环境执行——容器内无 docker CLI；请以 `docker compose up --build` 实际运行为准。）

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
    App.tsx            居民端（含 #/history 哈希路由）
    StatementSection.tsx / StatementAudioPlayer.tsx  书面陈述区段与可选播音播放器
    HistoryView.tsx    陈述与许可历史页
    statementTypes.ts / statementApi.ts / captionSafety.ts  类型/API/字幕纯文本安全
  host/            主持端应用（内部站，含记录员录音调阅与逐句撤回）
  private/review/  内部审核逻辑（私有，不随公开交付提供）
server/            Node.js 服务端：三个入口、API、JSON 存储、改发管线
  statementFixture.mjs  本题规范样本：三段声标时间轴、逐句同意与事件（唯一数据来源）
  mediaGenerator.mjs    确定性合成 WAV（声标+话音质感）与按句裁剪
  mediaAssets.mjs       素材落盘 server/media/ 与 manifest（启动幂等重建）
  mediaServe.mjs        WAV Range/条件请求/缓存应答
  media/                生成的原录音与 clips/<segmentId>.wav 裁剪（随工程交付）
tools/
  build-release.mjs    发布构建管线（三入口构建 + 公开交付组装 + 隐私自检）
  build-audio.mjs       音频样本生成 CLI（npm run build:audio）
  verify-audio.mjs      本题端到端实测（独立 Chromium 实播录音 + 声标/缓存/撤回核对）
  audioAnalysis.mjs     纯 Node WAV 读取与 Goertzel 声标识别
  make-public-map.mjs  公开 map 裁剪（仅获准出处）
  capture.mjs          Chromium 双入口触发异常 + 实际办理流程
  assemble-offline.mjs 组装离线环境
  diagnose.mjs         离线定位（公开模式 / 私有模式）
  metrics.mjs         指标汇总
  run-demo.mjs         npm run verify 端到端编排（Source Map 18 项）
releases/<R?>/     各次发行的公开交付（generated）
private-maps/      内部完整 map（generated，私有）
offline-env/       离线核对环境（generated）
diagnostics/audio-verify/  本题实测报告 report.md/json 与实录 WAV（generated）
```

## 说明

- 数据存储为 `data/db.json`（演示用 JSON 文件，首次启动自动播种三个议项、
  两条书面陈述与逐句许可，其中 `agenda-parking-oldtown` 的听证日期为非法日期，
  用于触发公开异常）。删除 `data/db.json` 后重启即恢复全新播种状态；
  `npm run verify` 与 `npm run verify:audio` 都会自行复位。
- 音频样本为代码确定性合成的规范声标样本（`server/media/`，由
  `tools/build-audio.mjs` 生成、服务启动幂等重建），不依赖真实居民录音或外部素材。
- 本演示的账号与数据仅用于隔离开发和测试，不作为生产配置；许可分段、
  `no-store`、令牌调阅等机制是本题要求的演示实现，生产环境还需接入正式
  同意管理、审计与密钥管理。
