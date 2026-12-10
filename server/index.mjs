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

  // 主持端接口需要令牌。
  router.use('/host', (req, res, next) => {
    const auth = req.headers.authorization ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!store.validToken(token)) {
      return res.status(401).json({ error: '未登录或令牌已失效' });
    }
    next();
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
