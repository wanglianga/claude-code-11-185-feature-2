/**
 * server/index.mjs
 *
 * 听证主持端服务端（Node.js + Express）。
 *
 * 三个本地入口：
 *  - 8080 官方站（公开）
 *  - 8081 社区自托管页（公开）
 *  - 8082 主持端（内部站，不向公众开放）
 *
 * 两个公开入口静态服务于当前发行的公开交付；主持端静态服务于
 * 内部构建。API 三个入口共享，主持端接口需要令牌。
 */

import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Store } from './store.mjs';
import { currentRelease, runPublish } from './publish.mjs';
import { ensureMediaAssets, clipPathForSegment, originalPathForStatement } from './mediaAssets.mjs';
import { sendWavFile } from './mediaServe.mjs';

const PORTS = {
  official: Number(process.env.PORT_OFFICIAL ?? 8080),
  community: Number(process.env.PORT_COMMUNITY ?? 8081),
  host: Number(process.env.PORT_HOST ?? 8082),
};

const RELEASES_DIR = path.resolve('releases');
const BUILD_DIR = path.resolve('build');
const DIAG_DIR = path.resolve('diagnostics/captured');

const store = new Store();

/** 服务端内部复核规则（与主持端内部审核引擎同源规则）。 */
const SERVER_FORBIDDEN = [
  /内部纪要|内部会议记录/,
  /机密|秘密|不予公开/,
  /未公开草案|送审稿/,
  /身份证号|手机号\d{6,}/,
];

const publishState = { running: false, lastIssue: null, log: '' };

// 启动时确保规范音频样本与分段裁剪存在（幂等确定性重建）。
try {
  const mediaManifest = ensureMediaAssets();
  const statementCount = Object.keys(mediaManifest.statements).length;
  console.log(`[server] 音频素材就绪：${statementCount} 份陈述、${Object.values(mediaManifest.statements).reduce((n, s) => n + Object.keys(s.segments).length, 0)} 个声段裁剪`);
} catch (err) {
  console.error(`[server] 音频素材初始化失败: ${err?.message ?? err}`);
}

function issueDir(issue, entry) {
  return path.join(RELEASES_DIR, issue, entry);
}

/** 当前发行的公开入口目录；无发行时返回 null。 */
function currentEntryDir(entry) {
  const current = currentRelease();
  if (!current) return null;
  const dir = issueDir(current.issue, entry);
  return fs.existsSync(dir) ? dir : null;
}

/** 主持端内部构建目录。 */
function currentHostDir() {
  const current = currentRelease();
  if (!current) return null;
  const dir = path.join(BUILD_DIR, current.issue, 'host');
  return fs.existsSync(dir) ? dir : null;
}

/** 共享 API 路由。 */
function apiRouter() {
  const router = express.Router();

  router.get('/agenda', (req, res) => {
    res.json(store.listAgenda());
  });

  router.get('/agenda/:id', (req, res) => {
    const item = store.getAgenda(req.params.id);
    if (!item) return res.status(404).json({ error: '议项不存在' });
    res.json(item);
  });

  // ---- 已受理书面陈述（公开视图：文字/字幕/出处 + 逐句许可范围） ----

  /** 公开陈述列表（历史页使用）；只含当前可公开的媒体 URL。 */
  router.get('/statements', (req, res) => {
    res.json(store.listPublicStatements());
  });

  /** 单份陈述的公开视图（前端轮询许可修订 rev 用）。 */
  router.get('/public/statements/:id', (req, res) => {
    const stmt = store.getStatement(req.params.id);
    if (!stmt) return res.status(404).json({ error: '书面陈述不存在' });
    res.json(store.publicStatement(stmt));
  });

  /**
   * 公开分段媒体：这是居民端唯一能取得音频的入口。
   * 服务端按当前许可状态逐段授权——未授权段 403、已撤回段 410；
   * 发送的是按该句时间轴切出的独立 WAV 裁剪文件，
   * 任何 Range/拖动/缓存命中都只能落在该句字节内。
   */
  router.get('/public/segments/:segmentId/media', (req, res) => {
    const found = store.findSegment(req.params.segmentId);
    if (!found) {
      return res.status(404).json({ error: '声段不存在', code: 'SEGMENT_NOT_FOUND' });
    }
    const { statement, segment } = found;
    if (!segment.consent.publicAudio) {
      res.set('Cache-Control', 'no-store');
      return res.status(403).json({
        error: '该声段未获公开播音授权，仅可查阅文字',
        code: 'MEDIA_NOT_LICENSED',
        segmentId: segment.id,
      });
    }
    if (segment.withdrawn) {
      res.set('Cache-Control', 'no-store');
      return res.status(410).json({
        error: '该句公开播音授权已撤回',
        code: 'CONSENT_WITHDRAWN',
        segmentId: segment.id,
        withdrawnAt: segment.withdrawnAt,
      });
    }
    const file = clipPathForSegment(segment.id);
    if (!fs.existsSync(file)) {
      return res.status(503).json({ error: '媒体素材尚未就绪', code: 'MEDIA_NOT_READY' });
    }
    // ETag 令牌含陈述 rev：同陈述其他句子撤回导致 rev 变化时，
    // 本句校验令牌也变化。许可媒体属同意敏感数据，统一 no-store：
    // 不写入浏览器/代理缓存，使“从缓存恢复”任何路径都无法绕过
    // 撤回后的实时授权（Range/ETag 仍支持拖动与条件探测）。
    sendWavFile(req, res, file, {
      etagToken: `clip:${segment.id}:sha:${statement.rev}:${segment.endSec}`,
      cacheControl: 'no-store',
    });
  });

  router.post('/agenda/:id/opinions', (req, res) => {
    const item = store.getAgenda(req.params.id);
    if (!item) return res.status(404).json({ error: '议项不存在' });
    const { nickname = '', contact = '', body = '' } = req.body ?? {};
    if (String(nickname).trim().length < 2) {
      return res.status(400).json({ error: '称呼太短' });
    }
    if (String(body).trim().length < 10) {
      return res.status(400).json({ error: '意见内容太短' });
    }
    const opinion = store.addOpinion({
      agendaId: item.id,
      nickname: String(nickname).trim(),
      contact: String(contact).trim(),
      body: String(body).trim(),
    });
    res.status(201).json({ id: opinion.id });
  });

  router.post('/host/login', (req, res) => {
    const { username = '', password = '' } = req.body ?? {};
    if (!store.checkHost(username, password)) {
      return res.status(401).json({ error: '账号或密码不正确' });
    }
    res.json({ token: store.issueToken() });
  });

  // 主持端接口需要令牌。<audio>/<video> 媒体请求无法设置 Authorization
  // 头，因此原录音媒体端点额外接受 ?token=（仅限本机隔离演示）。
  router.use('/host', (req, res, next) => {
    const auth = req.headers.authorization ?? '';
    let token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token && typeof req.query.token === 'string') token = req.query.token;
    if (!store.validToken(token)) {
      return res.status(401).json({ error: '未登录或令牌已失效' });
    }
    next();
  });

  // ---- 记录员：书面陈述、获准原录音调阅与逐句撤回 ----

  router.get('/host/statements', (req, res) => {
    res.json(store.listHostStatements());
  });

  /**
   * 记录员调阅“获准原录音”：完整原始 WAV（含全部三个声段），
   * 需主持端令牌；响应 private/no-store，不进入公开交付与公开缓存。
   */
  router.get('/host/statements/:id/original-media', (req, res) => {
    const stmt = store.getStatement(req.params.id);
    if (!stmt) return res.status(404).json({ error: '书面陈述不存在' });
    const file = originalPathForStatement(stmt.id);
    if (!file || !fs.existsSync(file)) {
      return res.status(503).json({ error: '原录音素材尚未就绪' });
    }
    sendWavFile(req, res, file, {
      etagToken: `original:${stmt.id}:${stmt.originalFile}`,
      cacheControl: 'private, no-store',
    });
  });

  /** 记录员撤回单个声段的公开播音授权（不影响其他已准段落）。 */
  router.post('/host/statements/:id/segments/:segmentId/withdraw', (req, res) => {
    let result;
    try {
      result = store.withdrawSegment(req.params.id, req.params.segmentId, {
        reason: String(req.body?.reason ?? ''),
        operator: String(req.body?.operator ?? 'host').slice(0, 40) || 'host',
      });
    } catch (err) {
      if (err?.code === 'NOT_PUBLIC_AUDIO') {
        return res.status(409).json({ error: err.message, code: err.code });
      }
      throw err;
    }
    if (!result) return res.status(404).json({ error: '陈述或声段不存在' });
    res.json({
      ok: true,
      changed: result.changed,
      rev: result.rev,
      withdrawnAt: result.at,
      statement: store.publicStatement(result.statement),
    });
  });

  router.get('/host/opinions', (req, res) => {
    res.json(store.listOpinions());
  });

  router.post('/host/opinions/:id/accept', (req, res) => {
    const op = store.acceptOpinion(req.params.id);
    if (!op) return res.status(404).json({ error: '意见不存在' });
    res.json({ ok: true });
  });

  router.post('/host/opinions/:id/reply', (req, res) => {
    const op = store.getOpinion(req.params.id);
    if (!op) return res.status(404).json({ error: '意见不存在' });
    if (op.status !== 'accepted') {
      return res.status(409).json({ error: '意见尚未受理或已答复' });
    }
    const body = String(req.body?.body ?? '').trim();
    if (body.length < 2) return res.status(400).json({ error: '答复内容太短' });
    // 服务端内部复核：命中规则的答复不得公示。
    if (SERVER_FORBIDDEN.some((p) => p.test(body))) {
      return res.status(422).json({ error: '答复未通过内部审核' });
    }
    store.replyOpinion(op.id, body);
    res.json({ ok: true });
  });

  router.post('/host/publish', (req, res) => {
    if (publishState.running) {
      return res.status(409).json({ error: '已有改发在进行中' });
    }
    const { makeupDate = '', note = '' } = req.body ?? {};
    publishState.running = true;
    publishState.log = '';
    runPublish({ makeupDate, note })
      .then(({ issue, log }) => {
        publishState.lastIssue = issue;
        publishState.log = log;
      })
      .catch((err) => {
        publishState.log = String(err?.message ?? err);
      })
      .finally(() => {
        publishState.running = false;
      });
    // 先返回批次号，前端轮询 publish-status。
    const current = currentRelease();
    const nextNo = current ? Number(current.issue.slice(1)) + 1 : 1;
    res.json({ issue: `R${nextNo}` });
  });

  router.get('/host/publish-status', (req, res) => {
    res.json(publishState);
  });

  // 诊断：客户端异常上报（公开入口与主持端都会上报）。
  router.post('/diagnostics/client-error', (req, res) => {
    const { entry = 'unknown', issue = 'unknown', message = '', stack = '', url = '', at = '' } =
      req.body ?? {};
    const dir = path.join(DIAG_DIR, String(issue));
    fs.mkdirSync(dir, { recursive: true });
    const record = {
      entry: String(entry),
      issue: String(issue),
      release: String(req.body?.release ?? ''),
      message: String(message),
      stack: String(stack),
      url: String(url),
      at: String(at || new Date().toISOString()),
    };
    const file = path.join(
      dir,
      `${record.entry}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`,
    );
    fs.writeFileSync(file, JSON.stringify(record, null, 2));
    res.status(204).end();
  });

  router.post('/diagnostics/heartbeat', (req, res) => {
    res.status(204).end();
  });

  return router;
}

/** 为一个入口创建应用。 */
function makeApp(entry) {
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  // API 元数据默认不缓存：许可状态（撤回）必须即时生效。
  // 媒体路由会按许可状态覆盖 Cache-Control（裁剪片段 must-revalidate、
  // 原录音 no-store）。
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', apiRouter());

  if (entry === 'host') {
    // 内部站：服务主持端内部构建。
    app.use((req, res, next) => {
      const dir = currentHostDir();
      if (!dir) {
        return res
          .status(503)
          .send('主持端尚未构建。请先运行 npm run build:entries 或 npm run verify。');
      }
      express.static(dir)(req, res, next);
    });
  } else {
    // 公开入口：服务当前发行的公开交付。
    app.use((req, res, next) => {
      const dir = currentEntryDir(entry);
      if (!dir) {
        return res
          .status(503)
          .send('公开入口尚未发布。请先运行 npm run build:entries 或 npm run verify。');
      }
      express.static(dir)(req, res, next);
    });
  }
  return app;
}

const servers = [];
for (const [entry, port] of Object.entries(PORTS)) {
  const app = makeApp(entry);
  const server = app.listen(port, () => {
    console.log(`[server] ${entry} 入口监听于 http://127.0.0.1:${port}`);
  });
  servers.push(server);
}

process.on('SIGTERM', () => servers.forEach((s) => s.close()));
process.on('SIGINT', () => servers.forEach((s) => s.close()));
