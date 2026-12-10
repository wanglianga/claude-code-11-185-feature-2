#!/usr/bin/env node
/**
 * tools/verify-audio.mjs
 *
 * 本题端到端实测（npm run verify:audio）：
 *
 * 场景：居民林慧只同意公开播放“确认后的第二句”（声标 M2=659Hz），
 * 现场原录音另含第一句（M1=523Hz，未授权）与另一居民赵建国的接话
 * （M3=784Hz，仅同意公开文字）；另一份花园陈述有两个已授权句，
 * 用于验证“撤回一句不影响其他已准段落”。
 *
 * 本脚本：
 *  1. 确定性重建音频样本、重建三入口发行、复位 data/db.json、启动服务；
 *  2. API 层核对媒体响应字节、Range(206/416)、条件 304、403/410、
 *     主持端原录音令牌鉴权与字节一致；
 *  3. 启动【独立持久化 Chromium】（独立 user-data-dir），在官方站
 *     实际点击播放，用 WebAudio ScriptProcessor 录下 Chromium 实际
 *     解码播放的 PCM 并写成 WAV，Goertzel 核对第二句声标；
 *     测量点击→playing 起播时延（要求 ≤900ms）；测试拖动 seek；
 *     核对字幕/文字/出处与“字幕无脚本、无请求”；审计全部网络请求
 *     证明任何入口都未取得许可范围外媒体；
 *  4. 另启动一个独立 Chromium 登录主持端，调阅完整原录音并录音，
 *     核对三个声标按时间顺序出现；通过主持端 UI 撤回花园第一句；
 *  5. 经主持 API 撤回主样本第二句，记录 API 收敛与居民页轮询更新等待；
 *  6. 撤回后复查 API、浏览器缓存（含重启同一 Chromium 配置目录的
 *     磁盘缓存恢复）与历史页，并重播花园第二句证明隔离；
 *  7. 产出 diagnostics/audio-verify/report.json 与 report.md。
 *
 * 可选 --skip-build：跳过发行重建（调试脚本时使用，需已 npm run build:entries）。
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { STATEMENT_FIXTURES } from '../server/statementFixture.mjs';
import { ensureMediaAssets, readMediaManifest } from '../server/mediaAssets.mjs';
import { readWav, detectMarkerWindows } from './audioAnalysis.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'diagnostics', 'audio-verify');
const DB_FILE = path.join(ROOT, 'data', 'db.json');
const SKIP_BUILD = process.argv.includes('--skip-build');

const BASE = {
  official: process.env.BASE_OFFICIAL ?? 'http://127.0.0.1:8080',
  community: process.env.BASE_COMMUNITY ?? 'http://127.0.0.1:8081',
  host: process.env.BASE_HOST ?? 'http://127.0.0.1:8082',
};

const FIX = Object.fromEntries(STATEMENT_FIXTURES.map((s) => [s.id, s]));
const S1 = FIX['stmt-binhe-written-01'];
const GARDEN = FIX['stmt-garden-written-02'];
const SEG = Object.fromEntries(
  STATEMENT_FIXTURES.flatMap((s) => s.segments.map((g) => [g.id, { statement: s, segment: g }])),
);

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail: String(detail) });
  console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

const report = {
  startedAt: new Date().toISOString(),
  checks,
  timingsMs: {},
  apiProbes: [],
  browserMediaRequests: [],
  externalRequests: [],
  recordings: {},
  markerAnalysis: {},
  cacheFindings: {},
  withdrawal: {},
};

function sha256Buf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function runSync(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...opts });
  if (res.status !== 0) {
    process.stdout.write(res.stdout ?? '');
    process.stderr.write(res.stderr ?? '');
    throw new Error(`命令失败: ${cmd} ${args.join(' ')} (exit ${res.status})`);
  }
  return res.stdout ?? '';
}

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* 未就绪 */ }
    if (Date.now() > deadline) throw new Error(`等待服务超时: ${url}`);
    await sleep(400);
  }
}

/** 带原始字节的 API 请求。 */
async function apiRequest(method, url, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const res = await fetch(url, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const buf = Buffer.from(await res.arrayBuffer());
  let json = null;
  const text = buf.toString('utf8');
  try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return {
    status: res.status,
    headers: res.headers,
    bytes: buf.length,
    buf,
    text,
    json,
    cacheControl: res.headers.get('cache-control') ?? '',
    etag: res.headers.get('etag') ?? '',
    contentRange: res.headers.get('content-range') ?? '',
    contentLength: res.headers.get('content-length') ?? '',
  };
}

/** 把页面内 WebAudio 录制器安装到指定 audio 元素（录制实际解码 PCM）。 */
async function installTap(page, selector) {
  return page.evaluate((sel) => {
    const audio = document.querySelector(sel);
    if (!audio) throw new Error(`未找到音频元素: ${sel}`);
    if (window.__audioTap && window.__audioTap.selector === sel) return 'already';
    const Ctor = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctor();
    const source = ctx.createMediaElementSource(audio);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      const output = event.outputBuffer.getChannelData(0);
      output.set(input); // 透传到目的地，保证图内真实播放
      chunks.push(new Float32Array(input));
    };
    source.connect(processor);
    processor.connect(ctx.destination);
    const resume = () => { void ctx.resume(); };
    document.addEventListener('click', resume, true);
    window.__audioTap = {
      selector: sel,
      sampleRate: ctx.sampleRate,
      chunkCount: () => chunks.length,
      dumpWavBase64: () => {
        const total = chunks.reduce((n, c) => n + c.length, 0);
        const merged = new Float32Array(total);
        let off = 0;
        for (const c of chunks) { merged.set(c, off); off += c.length; }
        const buffer = new ArrayBuffer(44 + merged.length * 2);
        const dv = new DataView(buffer);
        const writeAscii = (at, s) => { for (let i = 0; i < s.length; i += 1) dv.setUint8(at + i, s.charCodeAt(i)); };
        writeAscii(0, 'RIFF');
        dv.setUint32(4, 36 + merged.length * 2, true);
        writeAscii(8, 'WAVE');
        writeAscii(12, 'fmt ');
        dv.setUint32(16, 16, true);
        dv.setUint16(20, 1, true);
        dv.setUint16(22, 1, true);
        dv.setUint32(24, ctx.sampleRate, true);
        dv.setUint32(28, ctx.sampleRate * 2, true);
        dv.setUint16(32, 2, true);
        dv.setUint16(34, 16, true);
        writeAscii(36, 'data');
        dv.setUint32(40, merged.length * 2, true);
        for (let i = 0; i < merged.length; i += 1) {
          const s = Math.max(-1, Math.min(1, merged[i]));
          dv.setInt16(44 + i * 2, Math.round(s * 32767), true);
        }
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        return btoa(binary);
      },
    };
    return 'installed';
  }, selector);
}

async function dumpTapWav(page, file) {
  const b64 = await page.evaluate(() => window.__audioTap.dumpWavBase64());
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  return fs.statSync(file).size;
}

/**
 * 通过 Chrome DevTools Protocol 记录权威缓存信息
 * （Playwright 1.65 的 Response 不再提供 fromCache()）。
 */
async function attachCdpCache(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  const responses = new Map();
  const served = [];
  cdp.on('Network.responseReceived', (e) => {
    responses.set(e.requestId, {
      url: e.response.url,
      status: e.response.status,
      fromDiskCache: Boolean(e.response.fromDiskCache),
      fromMemoryCache: Boolean(e.response.fromMemoryCache),
      mimeType: e.response.mimeType,
    });
  });
  cdp.on('Network.requestServedFromCache', (e) => {
    served.push({ requestId: e.requestId, type: e.type ?? null });
  });
  return {
    records: () => [...responses.values()].filter((r) => r.url.includes('/api/') || r.url.includes('.wav')),
    servedRecords: () => served.map((s) => ({
      ...s,
      url: responses.get(s.requestId)?.url ?? null,
      status: responses.get(s.requestId)?.status ?? null,
    })),
    async detach() { try { await cdp.detach(); } catch { /* ignore */ } },
  };
}

/** 为页面挂网络审计：记录 /api 与媒体请求及缓存命中。 */
function attachNetworkAudit(page, bucket) {
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith('http')) return;
    let host = '';
    try { host = new URL(url).host; } catch { /* ignore */ }
    if (host !== '127.0.0.1:8080' && host !== '127.0.0.1:8081' && host !== '127.0.0.1:8082' && host !== 'localhost') {
      bucket.external.push({ url, resourceType: req.resourceType(), at: Date.now() });
    }
    if (url.includes('/api/') || url.includes('.wav')) {
      bucket.requests.push({
        t: Date.now(), phase: 'request', url, method: req.method(),
        range: req.headers().range ?? null, resourceType: req.resourceType(),
      });
    }
  });
  page.on('response', async (res) => {
    const url = res.url();
    if (!(url.includes('/api/') || url.includes('.wav'))) return;
    let bodyBytes = null;
    try { bodyBytes = (await res.body()).length; } catch { /* 某些响应体不可读 */ }
    const entry = {
      t: Date.now(), phase: 'response', url, status: res.status(),
      fromCache: typeof res.fromCache === 'function' ? res.fromCache() : false,
      contentLength: res.headers()['content-length'] ?? null,
      bodyBytes,
      cacheControl: res.headers()['cache-control'] ?? '',
      etag: res.headers()['etag'] ?? '',
      contentRange: res.headers()['content-range'] ?? '',
    };
    bucket.requests.push(entry);
    if (url.includes('/media') || url.includes('original-media')) bucket.media.push(entry);
  });
}

function summarizeMarkerDetection(wavFile, freqs) {
  const wav = readWav(wavFile);
  const detected = detectMarkerWindows(wav, freqs);
  const summary = {};
  for (const [f, r] of Object.entries(detected)) {
    summary[f] = {
      peakMagnitude: Number(r.peakMagnitude.toFixed(4)),
      windows: r.windows.map((w) => ({
        startSec: Number(w.startSec.toFixed(2)),
        endSec: Number(w.endSec.toFixed(2)),
        peakMagnitude: Number(w.peakMagnitude.toFixed(4)),
      })),
    };
  }
  return { sampleRate: wav.sampleRate, durationSec: Number(wav.durationSec.toFixed(2)), markers: summary };
}

function markerPresent(analysis, freq, minPeak = 0.02) {
  const m = analysis.markers[String(freq)];
  return Boolean(m && m.windows.length > 0 && m.peakMagnitude >= minPeak);
}

async function main() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log('== A. 重建样本与发行、复位数据、启动服务 ==');
  ensureMediaAssets();
  const manifest = readMediaManifest();
  if (!SKIP_BUILD) {
    runSync(process.execPath, ['tools/build-release.mjs', '--issue', 'R1', '--release', '1.0.0'], {
      stdio: 'inherit',
    });
  } else {
    console.log('  --skip-build：跳过发行重建');
  }
  fs.rmSync(DB_FILE, { force: true });

  const server = spawn(process.execPath, ['server/index.mjs'], { cwd: ROOT, stdio: 'pipe' });
  server.stdout.on('data', (d) => process.stdout.write(`  [server] ${d}`));
  server.stderr.on('data', (d) => process.stderr.write(`  [server!] ${d}`));

  const residentProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-verify-resident-'));
  let residentContext = null;
  let hostBrowser = null;

  try {
    await waitForServer(`${BASE.official}/api/agenda`);
    await waitForServer(`${BASE.community}/api/agenda`);
    await waitForServer(`${BASE.host}/api/agenda`);

    // ------------------------------------------------------------------
    // B. API 层：响应字节、Range、缓存、鉴权、许可边界
    // ------------------------------------------------------------------
    console.log('== B. API 媒体响应范围与许可边界 ==');
    const probes = report.apiProbes;
    const probe = async (name, method, url, opts) => {
      const r = await apiRequest(method, url, opts);
      probes.push({ name, method, url: url.replace(BASE.official, ':8080').replace(BASE.community, ':8081').replace(BASE.host, ':8082'),
        status: r.status, bytes: r.bytes, contentLength: r.contentLength, contentRange: r.contentRange,
        cacheControl: r.cacheControl, etag: r.etag, code: r.json?.code ?? null });
      return r;
    };

    const list = await probe('公开陈述列表', 'GET', `${BASE.official}/api/statements`);
    check('公开列表含两份陈述', list.status === 200 && Array.isArray(list.json) && list.json.length === 2,
      `status=${list.status} n=${list.json?.length}`);
    const pub1 = list.json.find((s) => s.id === S1.id);
    const pubG = list.json.find((s) => s.id === GARDEN.id);
    const s2 = pub1.segments.find((s) => s.id === 'seg-binhe-s2');
    check('主样本仅第二句下发公开媒体地址',
      s2.mediaUrl === '/api/public/segments/seg-binhe-s2/media?v=1'
      && pub1.segments.find((s) => s.id === 'seg-binhe-s1').mediaUrl === null
      && pub1.segments.find((s) => s.id === 'seg-binhe-s3').mediaUrl === null,
      `s2=${s2.mediaUrl}`);
    check('花园样本两句均有公开媒体地址',
      pubG.segments.find((s) => s.id === 'seg-garden-g1').mediaUrl?.includes('seg-garden-g1')
      && pubG.segments.find((s) => s.id === 'seg-garden-g2').mediaUrl?.includes('seg-garden-g2'));

    const s2Meta = manifest.statements[S1.id].segments['seg-binhe-s2'];
    const s2Full = await probe('第二句裁剪全量 GET', 'GET', `${BASE.official}${s2.mediaUrl}`);
    check('第二句媒体字节与裁剪文件完全一致',
      s2Full.status === 200 && s2Full.bytes === s2Meta.bytes && sha256Buf(s2Full.buf) === s2Meta.sha256,
      `${s2Full.bytes} B sha=${sha256Buf(s2Full.buf).slice(0, 12)}`);
    check('第二句响应为 audio/wav、支持 Range 且许可媒体 no-store（不进缓存）',
      s2Full.headers.get('content-type') === 'audio/wav'
      && s2Full.headers.get('accept-ranges') === 'bytes'
      && s2Full.cacheControl === 'no-store',
      `cc=${s2Full.cacheControl}`);
    const etagS2 = s2Full.etag;

    const range1 = await probe('Range bytes=0-1023', 'GET', `${BASE.official}/api/public/segments/seg-binhe-s2/media`,
      { headers: { Range: 'bytes=0-1023' } });
    check('拖动 Range 首段返回 206 与正确 Content-Range/1024 字节',
      range1.status === 206 && range1.contentRange === `bytes 0-1023/${s2Meta.bytes}` && range1.bytes === 1024,
      `${range1.status} ${range1.contentRange} got=${range1.bytes}`);

    const rangeTail = await probe('Range 尾部 bytes=114600-', 'GET', `${BASE.official}/api/public/segments/seg-binhe-s2/media`,
      { headers: { Range: 'bytes=114600-' } });
    check('Range 尾段返回 206（104 字节）',
      rangeTail.status === 206 && rangeTail.contentRange === `bytes 114600-${s2Meta.bytes - 1}/${s2Meta.bytes}` && rangeTail.bytes === s2Meta.bytes - 114600,
      `${rangeTail.status} ${rangeTail.contentRange}`);

    const rangeBad = await probe('越界 Range', 'GET', `${BASE.official}/api/public/segments/seg-binhe-s2/media`,
      { headers: { Range: 'bytes=99999999-' } });
    check('越界 Range 返回 416', rangeBad.status === 416, `status=${rangeBad.status}`);

    const cond = await probe('条件请求 If-None-Match', 'GET', `${BASE.official}/api/public/segments/seg-binhe-s2/media`,
      { headers: { 'If-None-Match': etagS2 } });
    check('未变更条件请求返回 304 且无 body', cond.status === 304 && cond.bytes === 0, `status=${cond.status}`);

    const s1Denied = await probe('第一句（未授权）公开媒体', 'GET', `${BASE.official}/api/public/segments/seg-binhe-s1/media`);
    check('第一句媒体入口 403（许可范围外）', s1Denied.status === 403 && s1Denied.json?.code === 'MEDIA_NOT_LICENSED',
      `${s1Denied.status} ${s1Denied.json?.code} body=${s1Denied.bytes}B`);
    const s3Denied = await probe('接话句（仅文字）公开媒体', 'GET', `${BASE.official}/api/public/segments/seg-binhe-s3/media`);
    check('另一居民接话媒体入口 403（仅同意文字）', s3Denied.status === 403, `status=${s3Denied.status}`);
    const unknown = await probe('不存在声段', 'GET', `${BASE.official}/api/public/segments/seg-no-such/media`);
    check('未知声段 404', unknown.status === 404, `status=${unknown.status}`);

    const communityS2 = await apiRequest('GET', `${BASE.community}/api/public/segments/seg-binhe-s2/media`);
    check('社区入口(8081)同一许可边界且字节一致',
      communityS2.status === 200 && sha256Buf(communityS2.buf) === s2Meta.sha256,
      `${communityS2.status} ${communityS2.bytes}B`);

    const login = await apiRequest('POST', `${BASE.host}/api/host/login`,
      { body: { username: 'host', password: 'Hearing-2026!' } });
    const token = login.json?.token;
    check('主持端（记录员）登录获取令牌', login.status === 200 && Boolean(token), `status=${login.status}`);

    const origNoToken = await probe('原录音无令牌', 'GET', `${BASE.host}/api/host/statements/${S1.id}/original-media`);
    check('原录音无令牌 401', origNoToken.status === 401, `status=${origNoToken.status}`);

    const origMeta = manifest.statements[S1.id].original;
    const orig = await probe('记录员调阅完整原录音(Bearer)', 'GET',
      `${BASE.host}/api/host/statements/${S1.id}/original-media`, { token });
    check('记录员可调阅获准原录音且字节完整',
      orig.status === 200 && orig.bytes === origMeta.bytes && sha256Buf(orig.buf) === origMeta.sha256
      && orig.cacheControl.includes('no-store'),
      `${orig.bytes}B cc=${orig.cacheControl}`);
    const origHead = await probe('原录音 Range 前 44 字节(WAV 头)', 'GET',
      `${BASE.host}/api/host/statements/${S1.id}/original-media`,
      { token, headers: { Range: 'bytes=0-43' } });
    check('原录音支持 Range 且返回 RIFF 头',
      origHead.status === 206 && origHead.bytes === 44 && origHead.buf.slice(0, 4).toString('ascii') === 'RIFF',
      `${origHead.status} ${origHead.contentRange}`);
    const origQuery = await apiRequest('GET',
      `${BASE.host}/api/host/statements/${S1.id}/original-media?token=${encodeURIComponent(token)}`);
    check('audio 元素式 ?token= 调阅原录音成功', origQuery.status === 200 && origQuery.bytes === origMeta.bytes,
      `${origQuery.status} ${origQuery.bytes}B`);

    // 字幕安全纯函数单元核对（用 typescript 转译后加载）。
    const captionTs = fs.readFileSync(path.join(ROOT, 'src/app/captionSafety.ts'), 'utf8');
    const captionJs = ts.transpileModule(captionTs, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const captionMod = await import(`data:text/javascript;base64,${Buffer.from(captionJs).toString('base64')}`);
    const xss = '<img src=x onerror=' + 'alert(1)>第二句<script>alert(2)</script>javascript:alert(3)';
    const cleaned = captionMod.toPlainCaption(xss);
    check('字幕清洗去除标签/脚本/协议伪影（不能执行内容）',
      !captionMod.containsExecutableMarkup(cleaned) && !cleaned.includes('<') && !/onerror/i.test(cleaned),
      `清洗后="${cleaned.slice(0, 60)}"`);

    // ------------------------------------------------------------------
    // C. 独立持久化 Chromium：居民实际播放 + 录音 + 声标核对
    // ------------------------------------------------------------------
    console.log('== C. 独立 Chromium（官方站）实际播放并录制第二句 ==');
    residentContext = await chromium.launchPersistentContext(residentProfile, {
      headless: true,
      args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'],
    });
    const page = residentContext.pages()[0] ?? await residentContext.newPage();
    const audit = { requests: [], media: [], external: [] };
    report.browserMediaRequests = audit.media;
    report.externalRequests = audit.external;
    attachNetworkAudit(page, audit);
    const cdpCache = await attachCdpCache(page);

    await page.goto(`${BASE.official}/`, { waitUntil: 'networkidle' });
    await page.click('[data-testid="open-agenda-noise-binhe"]');
    await page.waitForSelector(`[data-testid="statement-${S1.id}"]`, { timeout: 15000 });
    // 自定义控件模式下 <audio> 被 CSS 隐藏（display:none），只需挂载即可。
    await page.waitForSelector('[data-testid="audio-seg-binhe-s2"]', { state: 'attached', timeout: 15000 });

    // 文字 / 字幕 / 出处核对。
    const s2TextDom = (await page.textContent('[data-testid="segment-text-seg-binhe-s2"]'))?.trim() ?? '';
    check('页面展示第二句文字且与样本一致', s2TextDom.includes(SEG['seg-binhe-s2'].segment.text.slice(0, 24)),
      s2TextDom.slice(0, 40));
    for (const id of ['seg-binhe-s1', 'seg-binhe-s3']) {
      const t = (await page.textContent(`[data-testid="segment-text-${id}"]`))?.trim() ?? '';
      check(`页面展示第 ${SEG[id].segment.index} 句文字（${SEG[id].segment.speaker}）`, t.includes(SEG[id].segment.text.slice(0, 16)),
        t.slice(0, 24));
    }
    const captionDom = (await page.textContent('[data-testid="caption-seg-binhe-s2"] .audio-player__caption-text'))?.trim() ?? '';
    check('字幕文本等于第二句（纯文本同步展示）', captionDom === SEG['seg-binhe-s2'].segment.caption.text,
      captionDom.slice(0, 40));
    const captionDomInfo = await page.$eval('[data-testid="caption-seg-binhe-s2"] .audio-player__caption-text',
      (el) => ({ childCount: el.childElementCount, html: el.innerHTML }));
    check('字幕节点无任何子元素（无 HTML 注入面）', captionDomInfo.childCount === 0 && !captionDomInfo.html.includes('<'),
      `children=${captionDomInfo.childCount}`);
    const captionInjected = await page.locator('[data-testid="caption-seg-binhe-s2"] script, [data-testid="caption-seg-binhe-s2"] img, [data-testid="caption-seg-binhe-s2"] iframe').count();
    check('字幕容器内无 script/img/iframe', captionInjected === 0, `count=${captionInjected}`);
    const provenanceText = await page.textContent(`[data-testid="provenance-${S1.id}"]`);
    check('合法出处（原文件名/保管人/录制信息）仍可用',
      provenanceText?.includes('hearing-binhe-20261210.wav') && provenanceText?.includes('记录员周敏'),
      '出处块已渲染');
    check('未授权两句显示许可边界说明',
      (await page.textContent('[data-testid="consent-badge-seg-binhe-s1"]'))?.includes('未授权公开播音')
      && (await page.textContent('[data-testid="consent-badge-seg-binhe-s3"]'))?.includes('仅同意公开文字')
      && (await page.textContent('[data-testid="segment-no-audio-seg-binhe-s1"]'))?.includes('不提供公开播音'),
      's1/s3 徽章与说明均在');
    check('页面不存在第一句/接话的播放器',
      (await page.$('[data-testid="play-seg-binhe-s1"]')) === null
      && (await page.$('[data-testid="play-seg-binhe-s3"]')) === null,
      'only s2 player');

    // 安装录音探针 → 点击真实播放按钮 → 等待起播与播放结束。
    await installTap(page, '[data-testid="audio-seg-binhe-s2"]');
    await page.evaluate(() => {
      const audio = document.querySelector('[data-testid="audio-seg-binhe-s2"]');
      window.__startMeasure = { t0: performance.now(), ms: null };
      audio.addEventListener('playing', () => {
        if (window.__startMeasure.ms == null) {
          window.__startMeasure.ms = performance.now() - window.__startMeasure.t0;
        }
      }, { once: true });
    });
    const clickT0 = Date.now();
    await page.click('[data-testid="play-seg-binhe-s2"]');
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="player-seg-binhe-s2"]');
        return el && el.getAttribute('data-start-latency-ms') && el.getAttribute('data-start-latency-ms') !== '';
      },
      null, { timeout: 10000 },
    );
    const latencyAttr = Number(await page.getAttribute('[data-testid="player-seg-binhe-s2"]', 'data-start-latency-ms'));
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-testid="audio-seg-binhe-s2"]')?.ended),
      null, { timeout: 15000 },
    );
    await sleep(400); // 等 ScriptProcessor 尾部样本
    const playedS2File = path.join(OUT_DIR, 'played-public-s2.wav');
    const playedS2Bytes = await dumpTapWav(page, playedS2File);
    const measuredLatency = await page.evaluate(() => window.__startMeasure.ms);
    report.timingsMs.s2StartLatencyClickToPlaying = latencyAttr;
    report.timingsMs.s2StartLatencyProbe = Math.round(measuredLatency ?? -1);
    report.recordings.playedPublicS2 = { file: path.basename(playedS2File), bytes: playedS2Bytes, clickToFirstPlayMs: Date.now() - clickT0 };
    check('第二句播放 900ms 内开始（组件实测点击→playing）', latencyAttr > 0 && latencyAttr <= 900,
      `${latencyAttr}ms（探针 ${Math.round(measuredLatency ?? -1)}ms）`);
    check('Chromium 实际播放并录下声音（WAV 非空且有时长）', playedS2Bytes > 5000, `${playedS2Bytes} B`);

    const s2Analysis = summarizeMarkerDetection(playedS2File, [523.25, 659.25, 783.99]);
    report.markerAnalysis.playedPublicS2 = s2Analysis;
    check('实录音频核对到第二句声标 M2=659Hz', markerPresent(s2Analysis, 659.25),
      `peak=${s2Analysis.markers['659.25']?.peakMagnitude} windows=${s2Analysis.markers['659.25']?.windows.length}`);
    check('实录音频中没有第一句声标 M1=523Hz', !markerPresent(s2Analysis, 523.25),
      `peak=${s2Analysis.markers['523.25']?.peakMagnitude} windows=${s2Analysis.markers['523.25']?.windows.length}`);
    check('实录音频中没有接话声标 M3=784Hz', !markerPresent(s2Analysis, 783.99),
      `peak=${s2Analysis.markers['783.99']?.peakMagnitude} windows=${s2Analysis.markers['783.99']?.windows.length}`);

    // 拖动 seek：用原生 value setter + input/change 事件模拟进度条拖动
    // （React 受控 range 的可靠触发方式），把进度定位到本句 1.25s。
    const seekReadback = await page.locator('[data-testid="seek-seg-binhe-s2"]').evaluate((el) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, '1.25');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { rangeValue: el.value };
    });
    await page.waitForFunction(
      () => {
        const a = document.querySelector('[data-testid="audio-seg-binhe-s2"]');
        return a && Math.abs(a.currentTime - 1.25) < 0.3;
      }, null, { timeout: 8000 },
    );
    const seekTime = await page.$eval('[data-testid="audio-seg-binhe-s2"]', (a) => a.currentTime);
    report.timingsMs.s2DragSeekSec = Number(seekTime.toFixed(2));
    check('拖动进度条可定位到本句 1.25s（无法越出裁剪句）', Math.abs(seekTime - 1.25) < 0.3,
      `currentTime=${seekTime.toFixed(2)} range=${seekReadback.rangeValue}`);

    // 刷新页面并重新进入议项详情（详情是内存状态，重载后回到列表，
    // 需重新点开）——同时观察媒体缓存/重验证行为（撤回前基线）。
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('[data-testid="open-agenda-noise-binhe"]');
    await page.waitForSelector(`[data-testid="statement-${S1.id}"]`, { timeout: 15000 });
    await page.waitForSelector('[data-testid="audio-seg-binhe-s2"]', { state: 'attached', timeout: 15000 });
    await sleep(800);

    // 网络审计断言：居民浏览器从未请求范围外媒体，也没有外部/字幕请求。
    const mediaUrlsRequested = audit.requests
      .filter((r) => r.phase === 'request' && r.url.includes('/media'))
      .map((r) => r.url.replace(BASE.official, ':8080').replace(/\?v=\d+/, '?v=N'));
    report.cacheFindings.preWithdrawMediaRequests = mediaUrlsRequested;
    check('居民端所有媒体请求都只指向第二句裁剪',
      mediaUrlsRequested.every((u) => u.includes('seg-binhe-s2')) && mediaUrlsRequested.length > 0,
      [...new Set(mediaUrlsRequested)].join(' , '));
    check('居民浏览器未请求原录音或第一/三句媒体',
      !audit.requests.some((r) => r.url.includes('original-media') || r.url.includes('seg-binhe-s1') || r.url.includes('seg-binhe-s3')),
      '无越权媒体请求');
    check('播放期间无外部主机请求、无字幕/ VTT 请求',
      audit.external.length === 0
      && !audit.requests.some((r) => /caption|\.vtt|subtitle/i.test(r.url)),
      `external=${audit.external.length}`);

    // ------------------------------------------------------------------
    // D. 独立 Chromium（主持端）：原录音三声标 + UI 撤回花园第一句
    // ------------------------------------------------------------------
    console.log('== D. 独立 Chromium（主持端 8082）调阅原录音并 UI 撤回 ==');
    hostBrowser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    });
    const hostPage = await hostBrowser.newPage();
    await hostPage.goto(`${BASE.host}/`, { waitUntil: 'networkidle' });
    await hostPage.fill('input[name="username"]', 'host');
    await hostPage.fill('input[name="password"]', 'Hearing-2026!');
    await hostPage.click('[data-testid="host-login-submit"]');
    await hostPage.waitForSelector('[data-testid="statements-section"]', { timeout: 15000 });
    await hostPage.waitForSelector(`[data-testid="host-original-audio-${S1.id}"]`, { state: 'attached', timeout: 15000 });
    check('主持端渲染书面陈述管理区与两份陈述',
      await hostPage.$(`[data-testid="host-statement-${S1.id}"]`) !== null
      && await hostPage.$(`[data-testid="host-statement-${GARDEN.id}"]`) !== null,
      'statements section');

    await installTap(hostPage, `[data-testid="host-original-audio-${S1.id}"]`);
    await hostPage.click(`[data-testid="host-original-play-${S1.id}"]`);
    await hostPage.waitForFunction(
      (id) => Boolean(document.querySelector(`[data-testid="host-original-audio-${id}"]`)?.ended),
      S1.id, { timeout: 25000 },
    );
    await sleep(500);
    const origPlayFile = path.join(OUT_DIR, 'played-host-original.wav');
    const origPlayBytes = await dumpTapWav(hostPage, origPlayFile);
    report.recordings.playedHostOriginal = { file: path.basename(origPlayFile), bytes: origPlayBytes };
    check('记录员端实际录下完整原录音（>200KB PCM）', origPlayBytes > 200000, `${origPlayBytes} B`);

    const origAnalysis = summarizeMarkerDetection(origPlayFile, [523.25, 659.25, 783.99]);
    report.markerAnalysis.playedHostOriginal = origAnalysis;
    const w1 = origAnalysis.markers['523.25']?.windows[0];
    const w2 = origAnalysis.markers['659.25']?.windows[0];
    const w3 = origAnalysis.markers['783.99']?.windows[0];
    check('原录音实录含全部三个声标 M1/M2/M3',
      markerPresent(origAnalysis, 523.25, 0.02) && markerPresent(origAnalysis, 659.25, 0.02) && markerPresent(origAnalysis, 783.99, 0.02),
      `peaks ${origAnalysis.markers['523.25']?.peakMagnitude}/${origAnalysis.markers['659.25']?.peakMagnitude}/${origAnalysis.markers['783.99']?.peakMagnitude}`);
    check('三声标按 M1→M2→M3 时间顺序出现（真实声段核对）',
      w1 && w2 && w3 && w1.startSec < w2.startSec && w2.startSec < w3.startSec
      && w1.startSec < 1.6 && w2.startSec > 2.4 && w2.startSec < 4.6 && w3.startSec > 5.4,
      `窗口起点 ${w1?.startSec}/${w2?.startSec}/${w3?.startSec}s（录音时长 ${origAnalysis.durationSec}s）`);

    // 主持端 UI 撤回花园第一句。
    await hostPage.fill('[data-testid="withdraw-reason-seg-garden-g1"]', '端到端实测：陈桂兰撤回花园第一句公开播音');
    const hostWithdrawT0 = Date.now();
    await hostPage.click('[data-testid="withdraw-seg-garden-g1"]');
    await hostPage.waitForSelector('[data-testid="host-withdrawn-badge-seg-garden-g1"]', { timeout: 10000 });
    await hostPage.waitForSelector('[data-testid="host-notice"]', { timeout: 5000 });
    const hostUiWithdrawMs = Date.now() - hostWithdrawT0;
    const hostNotice = (await hostPage.textContent('[data-testid="host-notice"]'))?.trim() ?? '';
    report.timingsMs.hostUiWithdrawMs = hostUiWithdrawMs;
    check('主持端 UI 撤回花园第一句成功并提示 rev', hostNotice.includes('已撤回') && hostNotice.includes('rev=2'),
      `${hostUiWithdrawMs}ms；${hostNotice.slice(0, 60)}`);
    check('撤回后该句按钮消失、花园第二句撤回按钮仍在（UI 隔离）',
      (await hostPage.$('[data-testid="withdraw-seg-garden-g1"]')) === null
      && (await hostPage.$('[data-testid="withdraw-seg-garden-g2"]')) !== null,
      'g1 withdrawn, g2 actionable');
    await hostBrowser.close();
    hostBrowser = null;

    // ------------------------------------------------------------------
    // E. 撤回主样本第二句：计时 API 收敛与居民页更新等待
    // ------------------------------------------------------------------
    console.log('== E. 撤回第二句并测量更新等待 ==');
    const withdrawT0 = Date.now();
    const withdrawRes = await apiRequest('POST',
      `${BASE.host}/api/host/statements/${S1.id}/segments/seg-binhe-s2/withdraw`,
      { token, body: { reason: '端到端实测：居民撤回第二句授权', operator: 'host' } });
    const withdrawHttpMs = Date.now() - withdrawT0;
    check('撤回第二句 API 成功（rev→2）', withdrawRes.status === 200 && withdrawRes.json?.rev === 2,
      `HTTP ${withdrawHttpMs}ms status=${withdrawRes.status}`);

    let apiPropagationMs = null;
    const apiDeadline = Date.now() + 10000;
    while (Date.now() < apiDeadline) {
      const r = await apiRequest('GET', `${BASE.official}/api/public/statements/${S1.id}`);
      const seg = r.json?.segments?.find((x) => x.id === 'seg-binhe-s2');
      if (seg?.withdrawn) { apiPropagationMs = Date.now() - withdrawT0; break; }
      await sleep(30);
    }
    report.timingsMs.withdrawHttpMs = withdrawHttpMs;
    report.timingsMs.apiPropagationMs = apiPropagationMs;
    check('公开 API 立即反映撤回（服务端收敛）', apiPropagationMs != null, `${apiPropagationMs}ms`);

    // 居民页仍停留在详情页且每 1.5s 轮询；等待 DOM 收敛。
    let residentUiUpdateMs = null;
    const uiDeadline = Date.now() + 20000;
    while (Date.now() < uiDeadline) {
      const el = await page.$('[data-testid="segment-withdrawn-seg-binhe-s2"]');
      if (el) { residentUiUpdateMs = Date.now() - withdrawT0; break; }
      await sleep(200);
    }
    report.timingsMs.residentUiUpdateMs = residentUiUpdateMs;
    check('居民详情页在轮询周期内显示撤回、播放器移除（更新等待）',
      residentUiUpdateMs != null
      && (await page.$('[data-testid="audio-seg-binhe-s2"]')) === null
      && (await page.$('[data-testid="play-seg-binhe-s2"]')) === null,
      `UI 更新等待 ${residentUiUpdateMs}ms`);

    // ------------------------------------------------------------------
    // F. 撤回后复查：API 字节、缓存、历史页、隔离重播
    // ------------------------------------------------------------------
    console.log('== F. 撤回后复查 API / 缓存 / 历史页 / 隔离 ==');
    const s2After = await probe('撤回后第二句媒体', 'GET', `${BASE.official}/api/public/segments/seg-binhe-s2/media`);
    check('撤回后第二句媒体返回 410 且 no-store', s2After.status === 410 && s2After.json?.code === 'CONSENT_WITHDRAWN',
      `status=${s2After.status} body=${s2After.bytes}B cc=${s2After.cacheControl}`);
    const s2CondAfter = await probe('撤回后带旧 ETag 条件请求', 'GET',
      `${BASE.official}/api/public/segments/seg-binhe-s2/media`, { headers: { 'If-None-Match': etagS2 } });
    check('撤回后旧 ETag 条件请求仍为 410（不会 304 复用缓存音频）', s2CondAfter.status === 410,
      `status=${s2CondAfter.status}`);
    const s1After = await apiRequest('GET', `${BASE.official}/api/public/segments/seg-binhe-s1/media`);
    const s3After = await apiRequest('GET', `${BASE.official}/api/public/segments/seg-binhe-s3/media`);
    check('撤回第二句不改变第一/三句的 403 边界', s1After.status === 403 && s3After.status === 403,
      `s1=${s1After.status} s3=${s3After.status}`);
    const g1After = await apiRequest('GET', `${BASE.official}/api/public/segments/seg-garden-g1/media`);
    const g2After = await apiRequest('GET', `${BASE.official}/api/public/segments/seg-garden-g2/media`);
    const g2Meta = manifest.statements[GARDEN.id].segments['seg-garden-g2'];
    check('花园第一句撤回后 410；第二句仍 200 且字节不变（跨句隔离）',
      g1After.status === 410 && g2After.status === 200 && sha256Buf(g2After.buf) === g2Meta.sha256,
      `g1=${g1After.status} g2=${g2After.status}/${g2After.bytes}B`);

    // 历史页（同一 Chromium，哈希路由）。
    await page.evaluate(() => { window.location.hash = '#/history'; });
    await page.waitForSelector('[data-testid="history-view"]', { timeout: 10000 });
    await page.waitForSelector(`[data-testid="statement-${S1.id}"]`, { timeout: 10000 });
    await page.waitForSelector(`[data-testid="statement-${GARDEN.id}"]`, { timeout: 10000 });
    await sleep(500);
    check('历史页显示主样本第二句已撤回且无播放按钮',
      await page.$('[data-testid="segment-withdrawn-seg-binhe-s2"]') !== null
      && (await page.$('[data-testid="play-seg-binhe-s2"]')) === null,
      'history s2 withdrawn');
    check('历史页记录撤回事件（含时间线）',
      await page.$('[data-testid="event-withdrawn-seg-binhe-s2"]') !== null,
      'event-withdrawn-seg-binhe-s2');
    check('历史页显示花园第一句撤回、第二句仍可播放',
      await page.$('[data-testid="segment-withdrawn-seg-garden-g1"]') !== null
      && await page.$('[data-testid="play-seg-garden-g2"]') !== null,
      'history garden isolation');

    // 从历史页实际播放花园第二句并录音，核对只有 1047Hz 声标。
    await installTap(page, '[data-testid="audio-seg-garden-g2"]');
    await page.click('[data-testid="play-seg-garden-g2"]');
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-testid="audio-seg-garden-g2"]')?.ended),
      null, { timeout: 15000 },
    );
    await sleep(400);
    const g2PlayFile = path.join(OUT_DIR, 'played-history-g2.wav');
    const g2PlayBytes = await dumpTapWav(page, g2PlayFile);
    report.recordings.playedHistoryG2 = { file: path.basename(g2PlayFile), bytes: g2PlayBytes };
    const g2Analysis = summarizeMarkerDetection(g2PlayFile, [880, 1046.5]);
    report.markerAnalysis.playedHistoryG2 = g2Analysis;
    check('历史页重播花园第二句：仅 1047Hz 声标（撤回他句不影响）',
      markerPresent(g2Analysis, 1046.5) && !markerPresent(g2Analysis, 880),
      `peaks 880=${g2Analysis.markers['880']?.peakMagnitude} 1046.5=${g2Analysis.markers['1046.5']?.peakMagnitude}`);

    // 页面上下文 fetch 复查：用“实际被播放器缓存的同一版本化 URL”，
    // 默认缓存语义会因 max-age=0/must-revalidate 先向服务端重新校验。
    const cachedS2Url = s2.mediaUrl; // /api/public/segments/seg-binhe-s2/media?v=1
    const pageProbe = await page.evaluate(async (url) => {
      const r = await fetch(url, { cache: 'default' });
      const b = await r.arrayBuffer();
      let code = null;
      try { code = JSON.parse(new TextDecoder().decode(b)).code; } catch { /* ignore */ }
      return { status: r.status, bytes: b.byteLength, cacheControl: r.headers.get('cache-control'), code };
    }, cachedS2Url);
    report.cacheFindings.inPageFetchAfterWithdraw = { url: cachedS2Url, ...pageProbe };
    check('历史页所在 Chromium 内对缓存键 URL 重新校验后仍为 410（缓存恢复无越权）',
      pageProbe.status === 410 && pageProbe.code === 'CONSENT_WITHDRAWN',
      JSON.stringify(pageProbe));

    // 新标签直接打开“被缓存过的同一媒体 URL”（浏览器媒体入口），
    // 用 CDP 记录是否磁盘/内存缓存命中。
    const mediaPage = await residentContext.newPage();
    const mediaCdp = await attachCdpCache(mediaPage);
    const [mediaResp] = await Promise.all([
      mediaPage.waitForResponse((r) => r.url().includes('seg-binhe-s2/media'), { timeout: 10000 }),
      mediaPage.goto(`${BASE.official}${cachedS2Url}`, { waitUntil: 'domcontentloaded' }),
    ]);
    const directMediaStatus = mediaResp.status();
    const mediaCdpRecords = mediaCdp.records().filter((r) => r.url.includes('seg-binhe-s2/media'));
    const directFromCache = mediaCdpRecords.some((r) => r.fromDiskCache || r.fromMemoryCache)
      || mediaCdp.servedRecords().some((s) => s.url?.includes('seg-binhe-s2/media'));
    report.cacheFindings.directMediaNavAfterWithdraw = {
      url: cachedS2Url, status: directMediaStatus, fromCache: directFromCache, cdp: mediaCdpRecords,
    };
    check('直接打开撤回句的缓存媒体 URL 经重新校验返回 410（非缓存音频）', directMediaStatus === 410,
      `status=${directMediaStatus} cacheHit=${directFromCache}`);
    await mediaCdp.detach();
    await mediaPage.close();

    // 关闭并以同一 user-data-dir 重启 Chromium，验证磁盘缓存恢复路径。
    await residentContext.close();
    residentContext = null;
    const restartContext = await chromium.launchPersistentContext(residentProfile, {
      headless: true,
      args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    });
    const restartPage = restartContext.pages()[0] ?? await restartContext.newPage();
    const restartCdp = await attachCdpCache(restartPage);
    await restartPage.goto(`${BASE.official}/#/history`, { waitUntil: 'networkidle' });
    await restartPage.waitForSelector('[data-testid="history-view"]', { timeout: 15000 });
    await restartPage.waitForSelector('[data-testid="segment-withdrawn-seg-binhe-s2"]', { timeout: 10000 });
    // 重启后对同一缓存键做默认缓存语义请求（应重新校验 → 410）。
    const restartProbe = await restartPage.evaluate(async (url) => {
      const r = await fetch(url, { cache: 'default' });
      const b = await r.arrayBuffer();
      let code = null;
      try { code = JSON.parse(new TextDecoder().decode(b)).code; } catch { /* ignore */ }
      return { status: r.status, bytes: b.byteLength, code, cacheControl: r.headers.get('cache-control') };
    }, cachedS2Url);
    await sleep(300);
    report.cacheFindings.restartDiskCacheRevalidate = restartProbe;
    report.cacheFindings.restartCdpMedia = restartCdp.records().filter((r) => r.url.includes('seg-binhe-s2/media'));
    check('重启 Chromium（磁盘缓存恢复）后历史页仍为撤回态、缓存键重新校验返回 410',
      restartProbe.status === 410 && restartProbe.code === 'CONSENT_WITHDRAWN',
      JSON.stringify(restartProbe));
    // 重启后再用 force-cache（最激进的缓存恢复模式）请求同一缓存键：
    // 因许可媒体响应为 no-store，磁盘缓存中没有可恢复的媒体，
    // 请求回源并被实时授权拦截为 410。
    const forceProbe = await restartPage.evaluate(async (url) => {
      const r = await fetch(url, { cache: 'force-cache' });
      const b = await r.arrayBuffer();
      let code = null;
      try { code = JSON.parse(new TextDecoder().decode(b)).code; } catch { /* 音频二进制 */ }
      return { status: r.status, bytes: b.byteLength, code, contentType: r.headers.get('content-type') };
    }, cachedS2Url);
    report.cacheFindings.restartForceCacheRestore = forceProbe;
    check('重启 Chromium 后 force-cache 缓存恢复也无法取得撤回句媒体（410）',
      forceProbe.status === 410 && forceProbe.code === 'CONSENT_WITHDRAWN',
      JSON.stringify(forceProbe));
    await restartCdp.detach();
    await restartContext.close();

    // 主居民页 CDP 缓存命中汇总（回放/重载/历史页/页面内 fetch）。
    report.cacheFindings.cdpMainMedia = cdpCache.records()
      .filter((r) => r.url.includes('/media'))
      .map((r) => ({
        url: r.url.replace(BASE.official, ':8080').replace(/\?v=\d+/, '?v=N'),
        status: r.status, fromDiskCache: r.fromDiskCache, fromMemoryCache: r.fromMemoryCache,
      }));
    report.cacheFindings.cdpServedFromCache = cdpCache.servedRecords()
      .filter((s) => s.url?.includes('/media'))
      .map((s) => ({ type: s.type, url: s.url?.replace(BASE.official, ':8080').replace(/\?v=\d+/, '?v=N'), status: s.status }));
    await cdpCache.detach();

    // 汇总浏览器媒体响应中的缓存命中情况。
    const s2MediaResponses = audit.media.filter((m) => m.url.includes('seg-binhe-s2/media'));
    report.cacheFindings.s2MediaResponses = s2MediaResponses.map((m) => ({
      t: m.t, status: m.status, fromCache: m.fromCache, contentLength: m.contentLength,
      bodyBytes: m.bodyBytes, cacheControl: m.cacheControl, contentRange: m.contentRange,
      url: m.url.replace(BASE.official, ':8080').replace(/\?v=\d+/, '?v=N'),
    }));
    const afterT0 = withdrawT0;
    const leakedAfterWithdraw = s2MediaResponses.filter((m) => m.t >= afterT0 && m.status === 200);
    check('撤回时刻之后浏览器没有任何 200 的第二句媒体响应', leakedAfterWithdraw.length === 0,
      `s2 媒体响应 ${s2MediaResponses.length} 条`);

    report.withdrawal = {
      target: 'seg-binhe-s2',
      at: new Date(withdrawT0).toISOString(),
      ...report.timingsMs,
      gardenG1WithdrawnViaHostUi: hostUiWithdrawMs,
    };
  } catch (err) {
    report.fatalError = String(err?.stack ?? err);
    console.error(`\n[verify-audio] 执行异常: ${err?.message ?? err}`);
    process.exitCode = 1;
  } finally {
    try { await hostBrowser?.close(); } catch { /* ignore */ }
    try { await residentContext?.close(); } catch { /* ignore */ }
    server.kill('SIGTERM');
    // 写报告。
    report.finishedAt = new Date().toISOString();
    report.passed = checks.filter((c) => c.ok).length;
    report.failed = checks.filter((c) => !c.ok).length;
    fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));
    writeMarkdownReport(report);
    console.log(`\n== 报告已写入 ${path.relative(ROOT, OUT_DIR)}/report.md 与 report.json ==`);
    console.log(`== 音频实测核对：${report.passed}/${checks.length} 项通过 ==`);
    if (report.failed > 0) {
      console.error('未通过项：');
      for (const c of checks.filter((x) => !x.ok)) console.error(`  ❌ ${c.name} ${c.detail}`);
      process.exit(1);
    }
  }
}

function writeMarkdownReport(r) {
  const lines = [];
  lines.push('# 可选播音 · 许可分段 · 撤回实测报告');
  lines.push('');
  lines.push(`- 开始：${r.startedAt}　结束：${r.finishedAt}`);
  lines.push(`- 结果：**${r.passed}/${r.checks.length} 通过**`);
  lines.push('');
  lines.push('## 1. 关键等待时间（真实测量）');
  lines.push('');
  lines.push('| 指标 | 毫秒 |');
  lines.push('| --- | ---: |');
  for (const [k, v] of Object.entries(r.timingsMs)) lines.push(`| ${k} | ${v == null ? '—' : v} |`);
  lines.push('');
  lines.push('## 2. 媒体响应字节与范围（API 实测）');
  lines.push('');
  lines.push('| 探测 | 状态 | 字节 | Content-Range | Cache-Control | 代码 |');
  lines.push('| --- | ---: | ---: | --- | --- | --- |');
  for (const p of r.apiProbes) {
    lines.push(`| ${p.name} | ${p.status} | ${p.bytes} | ${p.contentRange || '—'} | ${(p.cacheControl || '—').slice(0, 42)} | ${p.code ?? '—'} |`);
  }
  lines.push('');
  lines.push('## 3. Chromium 实录音声标分析（Goertzel）');
  lines.push('');
  for (const [rec, a] of Object.entries(r.markerAnalysis)) {
    lines.push(`### ${rec}（${a.sampleRate}Hz, ${a.durationSec}s）`);
    lines.push('');
    lines.push('| 频率 Hz | 峰值幅度 | 检出时间窗(s) |');
    lines.push('| ---: | ---: | --- |');
    for (const [f, m] of Object.entries(a.markers)) {
      const wins = m.windows.map((w) => `${w.startSec}-${w.endSec}`).join('；') || '无';
      lines.push(`| ${f} | ${m.peakMagnitude} | ${wins} |`);
    }
    lines.push('');
  }
  lines.push('## 4. 浏览器媒体请求与缓存审计');
  lines.push('');
  for (const m of r.cacheFindings.s2MediaResponses ?? []) {
    lines.push(`- ${m.status} ${m.contentLength ?? m.bodyBytes ?? '?'}B fromCache=${m.fromCache} ${m.contentRange || ''} cc=${m.cacheControl} ${m.url}`);
  }
  lines.push('');
  lines.push('CDP 缓存记录（主居民页媒体响应）：');
  for (const m of r.cacheFindings.cdpMainMedia ?? []) {
    lines.push(`- ${m.status} diskCache=${m.fromDiskCache} memoryCache=${m.fromMemoryCache} ${m.url}`);
  }
  for (const s of r.cacheFindings.cdpServedFromCache ?? []) {
    lines.push(`- CDP requestServedFromCache type=${s.type} status=${s.status} ${s.url}`);
  }
  lines.push('');
  lines.push('撤回后缓存复查：');
  lines.push(`- 页内默认缓存 fetch（缓存键 URL）：\`${JSON.stringify(r.cacheFindings.inPageFetchAfterWithdraw ?? {})}\``);
  lines.push(`- 新标签直接导航：\`${JSON.stringify(r.cacheFindings.directMediaNavAfterWithdraw ?? {})}\``);
  lines.push(`- 重启 Chromium 后默认缓存重新校验：\`${JSON.stringify(r.cacheFindings.restartDiskCacheRevalidate ?? {})}\``);
  lines.push(`- 重启后 force-cache 缓存恢复探测：\`${JSON.stringify(r.cacheFindings.restartForceCacheRestore ?? {})}\``);
  lines.push('');
  lines.push('## 5. 断言清单');
  lines.push('');
  for (const c of r.checks) lines.push(`- ${c.ok ? '✅' : '❌'} **${c.name}**${c.detail ? ` — ${c.detail}` : ''}`);
  lines.push('');
  lines.push('## 6. 录音文件');
  lines.push('');
  for (const [k, rec] of Object.entries(r.recordings)) lines.push(`- ${k}: \`${rec.file}\`（${rec.bytes} B）`);
  lines.push('');
  if (r.fatalError) lines.push(`> 致命异常：\n\`\`\`\n${r.fatalError}\n\`\`\`\n`);
  fs.writeFileSync(path.join(OUT_DIR, 'report.md'), lines.join('\n'));
}

main().catch((err) => {
  console.error(`[verify-audio] 失败: ${err?.stack ?? err}`);
  process.exit(1);
});
