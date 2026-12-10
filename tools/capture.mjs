/**
 * tools/capture.mjs
 *
 * Chromium 采集与办理脚本（playwright，本地无头 Chromium）。
 *
 * 子命令：
 *   trigger --issue <R?>   用两个本地 Chromium 实例分别打开官方站与
 *                          社区自托管页，触发同一公开异常，等待服务端
 *                          记录诊断栈，并把栈整理到 diagnostics/stacks/。
 *   workflow               实际办理：两个入口各提交一条意见；主持人登录
 *                          内部站受理并答复；居民在社区入口读到获准答复；
 *                          主持人提交一条违规答复触发内部异常（内部栈）。
 *   publish --makeup-date <iso> --note <text>
 *                          主持人在内部站点击“改发”，等待新发行生效。
 *
 * 环境：BASE_OFFICIAL / BASE_COMMUNITY / BASE_HOST 可覆盖端口。
 */

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = {
  official: process.env.BASE_OFFICIAL ?? 'http://127.0.0.1:8080',
  community: process.env.BASE_COMMUNITY ?? 'http://127.0.0.1:8081',
  host: process.env.BASE_HOST ?? 'http://127.0.0.1:8082',
};
const BAD_ITEM = 'agenda-parking-oldtown';
const GOOD_ITEM = 'agenda-noise-binhe';
const CAPTURED_DIR = path.resolve('diagnostics/captured');
const STACKS_DIR = path.resolve('diagnostics/stacks');

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
    else out._.push(argv[i]);
  }
  return out;
}

/** 等待服务端把某入口某批次的异常栈写入 diagnostics/captured。 */
async function waitForCapture(issue, entry, since, timeoutMs = 30000) {
  const dir = path.join(CAPTURED_DIR, issue);
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (fs.existsSync(dir)) {
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.startsWith(`${entry}-`) && f.endsWith('.json'))
        .map((f) => path.join(dir, f))
        .filter((f) => fs.statSync(f).mtimeMs >= since)
        .sort();
      if (files.length > 0) {
        return JSON.parse(fs.readFileSync(files[files.length - 1], 'utf8'));
      }
    }
    if (Date.now() > deadline) {
      throw new Error(`等待 ${issue}/${entry} 的诊断栈超时`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

/** 解析 V8 栈，提取 assets/app.js 帧的生成位置。 */
export function parseStackFrames(stack) {
  const frames = [];
  for (const line of String(stack).split('\n')) {
    const m = /\((https?:\/\/[^)]+):(\d+):(\d+)\)\s*$/.exec(line)
      ?? /(https?:\/\/\S+):(\d+):(\d+)\s*$/.exec(line);
    if (!m) continue;
    const url = m[1];
    if (!url.includes('/assets/app.js')) continue;
    frames.push({
      file: url.slice(url.indexOf('/assets/')),
      line: Number(m[2]),
      column: Number(m[3]),
    });
  }
  return frames;
}

/** 用一个 Chromium 实例在指定入口触发公开异常。 */
async function triggerOnEntry(entry) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(`${BASE[entry]}/`, { waitUntil: 'networkidle' });
    await page.click(`[data-testid="open-${BAD_ITEM}"]`);
    await page.waitForSelector('[data-testid="public-error"]', { timeout: 15000 });
    // 等待客户端把栈 POST 到服务端。
    await page.waitForTimeout(800);
    return await page.textContent('[data-testid="public-error"]');
  } finally {
    await browser.close();
  }
}

/** 子命令 trigger：两个 Chromium 实例触发同一异常。 */
async function cmdTrigger(issue) {
  const since = Date.now() - 1000;
  fs.mkdirSync(STACKS_DIR, { recursive: true });
  // 两个本地 Chromium 入口：官方站与社区自托管页各一个实例。
  const [noticeOfficial, noticeCommunity] = await Promise.all([
    triggerOnEntry('official'),
    triggerOnEntry('community'),
  ]);
  console.log(`[capture] 两入口异常提示均已出现: "${noticeOfficial.slice(0, 20)}…"`);
  const [capOfficial, capCommunity] = await Promise.all([
    waitForCapture(issue, 'official', since),
    waitForCapture(issue, 'community', since),
  ]);
  const out = {};
  for (const cap of [capOfficial, capCommunity]) {
    const frames = parseStackFrames(cap.stack);
    const record = {
      entry: cap.entry,
      issue: cap.issue,
      release: cap.release,
      message: cap.message,
      capturedAt: cap.at,
      frames,
      rawStack: cap.stack,
    };
    const file = path.join(STACKS_DIR, `${issue}-${cap.entry}.json`);
    fs.writeFileSync(file, JSON.stringify(record, null, 2));
    out[cap.entry] = { file, frames: frames.length, message: cap.message };
    console.log(
      `[capture] ${issue}/${cap.entry}: ${frames.length} 个 app.js 帧, ` +
        `首帧 ${frames[0]?.file}:${frames[0]?.line}:${frames[0]?.column}`,
    );
  }
  return out;
}

/** 子命令 workflow：实际办理申请与答复。 */
async function cmdWorkflow() {
  // 1. 居民在两个入口各提交一条意见（申请）。
  const submissions = [
    {
      entry: 'official',
      nickname: '滨河路沿线住户',
      body: '建议把听证时间调整到周六上午，方便上班族参加，并申请将补开听证日纳入公开日历。',
    },
    {
      entry: 'community',
      nickname: '社区志愿者',
      body: '希望听证材料提前一周在社区公告栏张贴纸质版，方便不常上网的居民查阅。',
    },
    {
      entry: 'official',
      nickname: '夜班出租车司机',
      body: '夜间施工结束时间建议提前到二十二点，并公示每日施工计划。',
    },
  ];
  const opinionIds = [];
  for (const sub of submissions) {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.goto(`${BASE[sub.entry]}/`, { waitUntil: 'networkidle' });
      await page.click(`[data-testid="open-${GOOD_ITEM}"]`);
      await page.fill('input[name="nickname"]', sub.nickname);
      await page.fill('textarea[name="body"]', sub.body);
      await page.click('[data-testid="opinion-submit"]');
      await page.waitForSelector('[data-testid="opinion-submitted"]', { timeout: 10000 });
      console.log(`[capture] ${sub.entry} 入口意见已提交（${sub.nickname}）`);
    } finally {
      await browser.close();
    }
  }

  // 2. 主持人登录内部站，受理并答复。
  const host = await chromium.launch({ headless: true });
  try {
    const page = await host.newPage();
    await page.goto(`${BASE.host}/`, { waitUntil: 'networkidle' });
    await page.fill('input[name="username"]', 'host');
    await page.fill('input[name="password"]', 'Hearing-2026!');
    await page.click('[data-testid="host-login-submit"]');
    await page.waitForSelector('text=意见办理队列', { timeout: 10000 });
    // 逐条受理（每次重新查询，避免 DOM 更新后元素失效）。
    for (;;) {
      const btn = await page.$('[data-testid^="accept-"]');
      if (!btn) break;
      const testid = await btn.getAttribute('data-testid');
      const id = testid.replace('accept-', '');
      opinionIds.push(id);
      await btn.click();
      await page.waitForSelector(`[data-testid="reply-input-${id}"]`, { timeout: 5000 });
    }
    console.log(`[capture] 主持人已受理 ${opinionIds.length} 条意见: ${opinionIds.join(', ')}`);
    // 前两条逐条答复（获准公示）；第三条留作违规答复测试。
    const replies = [
      '已采纳。本轮听证调整至周六上午举行，补开听证日将随下一次改发纳入公开日历。',
      '已采纳。听证材料将于听证日前七日在社区公告栏张贴纸质版。',
    ];
    for (let i = 0; i < replies.length && i < opinionIds.length; i += 1) {
      const id = opinionIds[i];
      await page.fill(`[data-testid="reply-input-${id}"]`, replies[i]);
      await page.click(`[data-testid="reply-${id}"]`);
      await page.waitForTimeout(600);
    }
    console.log('[capture] 主持人已答复前两条意见并获准公示');

    // 3. 主持人对第三条意见尝试违规答复：内部审核引擎抛出异常（内部栈）。
    const since = Date.now() - 1000;
    const forbiddenId = opinionIds[opinionIds.length - 1];
    if (forbiddenId) {
      await page.fill(
        `[data-testid="reply-input-${forbiddenId}"]`,
        '具体情况详见内部纪要第 4 号。',
      );
      await page.click(`[data-testid="reply-${forbiddenId}"]`);
      await page.waitForSelector('text=未通过内部审核', { timeout: 10000 });
      const cap = await waitForCapture('R1', 'host', since);
      const frames = parseStackFrames(cap.stack);
      fs.mkdirSync(STACKS_DIR, { recursive: true });
      fs.writeFileSync(
        path.join(STACKS_DIR, 'internal-host.json'),
        JSON.stringify(
          { entry: 'host', issue: cap.issue, message: cap.message, frames, rawStack: cap.stack },
          null,
          2,
        ),
      );
      console.log(`[capture] 内部异常已记录（${cap.message.slice(0, 40)}…），内部栈 ${frames.length} 帧`);
    }
  } finally {
    await host.close();
  }

  // 4. 居民在社区入口读到获准答复。
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(`${BASE.community}/`, { waitUntil: 'networkidle' });
    await page.click(`[data-testid="open-${GOOD_ITEM}"]`);
    await page.waitForSelector('[data-testid="approved-reply"]', { timeout: 10000 });
    const replyText = await page.textContent('[data-testid="approved-reply"]');
    console.log(`[capture] 居民在社区入口读到获准答复: "${replyText.trim().slice(0, 30)}…"`);
  } finally {
    await browser.close();
  }
}

/** 子命令 publish：主持人在内部站执行改发。 */
async function cmdPublish(makeupDate, note) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(`${BASE.host}/`, { waitUntil: 'networkidle' });
    await page.fill('input[name="username"]', 'host');
    await page.fill('input[name="password"]', 'Hearing-2026!');
    await page.click('[data-testid="host-login-submit"]');
    await page.waitForSelector('[data-testid="makeup-date"]', { timeout: 10000 });
    await page.fill('[data-testid="makeup-date"]', makeupDate);
    await page.fill('[data-testid="publish-note"]', note);
    await page.click('[data-testid="publish-button"]');
    // 改发包含完整重建，等待完成提示。
    await page.waitForSelector('text=改发完成', { timeout: 120000 });
    const notice = await page.textContent('[data-testid="host-notice"]');
    console.log(`[capture] ${notice.trim()}`);
  } finally {
    await browser.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  if (cmd === 'trigger') {
    await cmdTrigger(args.issue ?? 'R1');
  } else if (cmd === 'workflow') {
    await cmdWorkflow();
  } else if (cmd === 'publish') {
    await cmdPublish(args['makeup-date'] ?? '', args.note ?? '改发');
  } else {
    console.error('用法: node tools/capture.mjs trigger|workflow|publish [选项]');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`[capture] 失败: ${err.message}`);
  process.exit(1);
});
