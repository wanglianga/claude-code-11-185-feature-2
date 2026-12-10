/**
 * tools/run-demo.mjs
 *
 * 端到端验证编排（npm run verify）：
 *  1. 复位工作区（恢复获准补开听证日表到首次发布状态）
 *  2. 构建发行 R1（1.0.0），并重复构建验证“可重建”
 *  3. 启动服务端（官方站 8080 / 社区站 8081 / 主持端 8082）
 *  4. 两个本地 Chromium 入口触发同一公开异常（R1 历史栈）
 *  5. 实际办理：居民提交申请、主持人受理答复、违规答复触发内部异常
 *  6. 主持人在内部站改发 → 发行 R2（1.0.1）
 *  7. 再次用两个 Chromium 入口触发同一异常（R2 当前栈）
 *  8. 组装离线环境，离线定位四条栈（当前两条 + 历史两条交错）
 *  9. 内部维护员用私有 map 查完整内部栈
 * 10. 指标汇总与全部断言
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const MAKEUP_FILE = path.join(ROOT, 'shared/date/approvedMakeupDates.ts');
const MAKEUP_PRISTINE = path.join(ROOT, 'tools/fixtures/approvedMakeupDates.pristine.ts');
const OFFLINE_DIR = path.join(ROOT, 'offline-env');

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: opts.quiet ? 'pipe' : 'inherit',
    env: { ...process.env, ...(opts.env ?? {}) },
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    if (opts.quiet) {
      process.stdout.write(res.stdout ?? '');
      process.stderr.write(res.stderr ?? '');
    }
    throw new Error(`命令失败: ${cmd} ${args.join(' ')}`);
  }
  return res.stdout ?? '';
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* 尚未就绪 */ }
    if (Date.now() > deadline) throw new Error(`等待服务超时: ${url}`);
    await new Promise((r) => setTimeout(r, 400));
  }
}

function* walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

async function main() {
  console.log('== 1. 复位工作区 ==');
  for (const d of ['releases', 'build', 'private-maps', 'diagnostics', 'offline-env']) {
    fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });
  }
  fs.rmSync(path.join(ROOT, 'data/db.json'), { force: true });
  fs.copyFileSync(MAKEUP_PRISTINE, MAKEUP_FILE);

  console.log('== 2. 构建发行 R1（1.0.0）==');
  run(process.execPath, ['tools/build-release.mjs', '--issue', 'R1', '--release', '1.0.0']);
  const hashBefore = {
    official: sha256File(path.join(ROOT, 'releases/R1/official/assets/app.js')),
    community: sha256File(path.join(ROOT, 'releases/R1/community/assets/app.js')),
  };

  console.log('== 2b. 重复构建 R1，验证可重建性 ==');
  run(process.execPath, ['tools/build-release.mjs', '--issue', 'R1', '--release', '1.0.0'], { quiet: true });
  const hashAfter = {
    official: sha256File(path.join(ROOT, 'releases/R1/official/assets/app.js')),
    community: sha256File(path.join(ROOT, 'releases/R1/community/assets/app.js')),
  };
  check('可重建：官方站两次构建字节一致', hashBefore.official === hashAfter.official);
  check('可重建：社区站两次构建字节一致', hashBefore.community === hashAfter.community);
  check('两入口脚本文件名相同且发行号相同',
    fs.existsSync(path.join(ROOT, 'releases/R1/official/assets/app.js'))
    && fs.existsSync(path.join(ROOT, 'releases/R1/community/assets/app.js')));

  console.log('== 3. 启动服务端 ==');
  const server = spawn(process.execPath, ['server/index.mjs'], { cwd: ROOT, stdio: 'pipe' });
  server.stdout.on('data', (d) => process.stdout.write(`  [server] ${d}`));
  server.stderr.on('data', (d) => process.stderr.write(`  [server!] ${d}`));
  try {
    await waitForServer('http://127.0.0.1:8080/api/agenda');
    await waitForServer('http://127.0.0.1:8081/api/agenda');
    await waitForServer('http://127.0.0.1:8082/api/agenda');
    console.log('  三个入口均已就绪（8080 官方站 / 8081 社区站 / 8082 主持端）');

    console.log('== 4. 两个本地 Chromium 入口触发同一公开异常（R1） ==');
    run(process.execPath, ['tools/capture.mjs', 'trigger', '--issue', 'R1']);

    console.log('== 5. 实际办理：申请、受理、答复、内部异常 ==');
    run(process.execPath, ['tools/capture.mjs', 'workflow']);

    console.log('== 6. 主持人在内部站改发（→ R2 / 1.0.1） ==');
    run(process.execPath, [
      'tools/capture.mjs', 'publish',
      '--makeup-date', '2027-01-22',
      '--note', '应居民申请改期的补开听证日',
    ]);
    const current = JSON.parse(fs.readFileSync(path.join(ROOT, 'releases/current.json'), 'utf8'));
    check('改发生效：当前发行为 R2（1.0.1）', current.issue === 'R2' && current.release === '1.0.1');

    console.log('== 7. 两个 Chromium 入口再次触发同一异常（R2） ==');
    run(process.execPath, ['tools/capture.mjs', 'trigger', '--issue', 'R2']);
  } finally {
    server.kill('SIGTERM');
  }

  console.log('== 8. 组装离线环境并离线定位 ==');
  run(process.execPath, ['tools/assemble-offline.mjs', '--out', OFFLINE_DIR]);
  const order = JSON.parse(
    fs.readFileSync(path.join(OFFLINE_DIR, 'stacks/index.json'), 'utf8'),
  ).order;
  const stackArgs = order.map((f) => path.join(OFFLINE_DIR, 'stacks', f)).join(',');
  run(process.execPath, [
    'tools/diagnose.mjs', '--pkg', OFFLINE_DIR,
    '--stacks', stackArgs,
    '--out', path.join(ROOT, 'diagnostics/diagnosis.json'),
  ]);
  const diagnosis = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'diagnostics/diagnosis.json'), 'utf8'),
  );
  const byFile = Object.fromEntries(diagnosis.map((r) => [r.stackFile, r]));

  // 断言 1：两条当前信号（不同生成位置）定位到同一获准语句。
  const curO = byFile['current-official.json'];
  const curC = byFile['current-community.json'];
  const topOf = (r) => r.frames.find((f) => f.resolved)?.resolved;
  const topO = topOf(curO);
  const topC = topOf(curC);
  check('当前两栈均归属 R2 且与采集批次一致',
    curO.attributedIssue === 'R2' && curC.attributedIssue === 'R2'
    && curO.claimedIssueMatch === true && curC.claimedIssueMatch === true);
  check('同一公开异常落在不同生成位置',
    curO.frames[0].generated.line !== curC.frames[0].generated.line
    || curO.frames[0].generated.column !== curC.frames[0].generated.column,
    `official ${curO.frames[0].generated.line}:${curO.frames[0].generated.column} vs ` +
    `community ${curC.frames[0].generated.line}:${curC.frames[0].generated.column}`);
  check('两条当前信号定位到同一获准语句',
    topO.source === topC.source && topO.line === topC.line && topO.statement === topC.statement,
    `${topO.source}:${topO.line} 「${topO.statement.slice(0, 40)}」`);

  // 断言 2：历史栈（仅入口标识+生成位置）归属 R1 并对到 R1 内容。
  const hisO = byFile['historical-official.json'];
  const hisC = byFile['historical-community.json'];
  check('历史栈仅凭入口标识+生成位置归属到 R1',
    hisO.attributedIssue === 'R1' && hisC.attributedIssue === 'R1',
    `official→${hisO.attributedIssue}, community→${hisC.attributedIssue}`);
  const hisTopO = topOf(hisO);
  check('历史栈对到 R1 获准语句（来自 R1 获准出处）',
    Boolean(hisTopO) && hisTopO.sourceFile.includes('releases/R1/') && hisTopO.statement.length > 0,
    hisTopO ? `${hisTopO.sourceFile}:${hisTopO.line}` : '未解析');

  // 断言 2b：对照——同一历史位置若错配到 R2，会得到不同的语句。
  run(process.execPath, [
    'tools/diagnose.mjs', '--pkg', OFFLINE_DIR,
    '--stacks', path.join(OFFLINE_DIR, 'stacks/historical-official.json'),
    '--force-issue', 'R2',
    '--out', path.join(ROOT, 'diagnostics/crosscheck-R2.json'),
  ], { quiet: true });
  const cross = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'diagnostics/crosscheck-R2.json'), 'utf8'),
  )[0];
  const crossTop = topOf(cross);
  check('对照：历史位置错配到 R2 时语句不同（证明归属准确）',
    !crossTop || crossTop.statement !== hisTopO.statement || crossTop.line !== hisTopO.line,
    crossTop ? `错配 R2 会得到 ${crossTop.source}:${crossTop.line}` : '错配 R2 无法解析');

  // 断言 3：共用组件链——栈经过多个可公开的共用组件。
  const sharedFiles = new Set(curO.frames.filter((f) => f.resolved).map((f) => f.resolved.source));
  check('异常栈经过多个可公开的共用组件', sharedFiles.size >= 3,
    [...sharedFiles].map((s) => s.replace('../../approved-sources/', '')).join(', '));

  console.log('== 9. 内部维护员私有资料检查 ==');
  run(process.execPath, [
    'tools/diagnose.mjs',
    '--private-map', path.join(ROOT, 'private-maps/R2/official.app.js.map'),
    '--stack', path.join(ROOT, 'diagnostics/stacks/R2-official.json'),
    '--out', path.join(ROOT, 'diagnostics/private-official.json'),
  ]);
  const privateOfficial = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'diagnostics/private-official.json'), 'utf8'),
  );
  const publicNullFrames = curO.frames.filter((f) => !f.resolved).length;
  check('内部维护员可查完整内部栈（公开缺失的帧私有全部可解）',
    publicNullFrames > 0 && privateOfficial.frames.every((f) => f.resolved),
    `公开 map 缺失 ${publicNullFrames} 帧 → 私有 map 解析全部 ${privateOfficial.frames.length} 帧`);
  const privateMapSources = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'private-maps/R2/official.app.js.map'), 'utf8'),
  ).sources.join('\n');
  check('私有资料含入口专用路径与行信息（公开资料不含）',
    privateMapSources.includes('src/entries/officialPrelude.ts')
    && privateMapSources.includes('src/main.official.tsx')
    && privateMapSources.includes('node_modules/react-dom'));
  run(process.execPath, [
    'tools/diagnose.mjs',
    '--private-map', path.join(ROOT, 'private-maps/R1/host.app.js.map'),
    '--stack', path.join(ROOT, 'diagnostics/stacks/internal-host.json'),
    '--out', path.join(ROOT, 'diagnostics/private-host.json'),
  ]);
  const privateHost = fs.readFileSync(path.join(ROOT, 'diagnostics/private-host.json'), 'utf8');
  check('内部异常定位到内部审核逻辑（src/private/review）',
    privateHost.includes('src/private/review/reviewEngine.ts'));

  console.log('== 10. 隐私边界与指标 ==');
  // 公开交付不得出现内部痕迹。
  let publicLeak = null;
  for (const file of walk(OFFLINE_DIR)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const needle of ['src/private', 'sourcesContent', 'private-maps', 'node_modules']) {
      if (text.includes(needle)) { publicLeak = `${file} 命中 ${needle}`; break; }
    }
    if (publicLeak) break;
  }
  check('公开交付与离线环境不含内部源码/路径/行信息', publicLeak === null, publicLeak ?? '');
  const publicMapText = fs.readFileSync(
    path.join(ROOT, 'releases/R2/official/assets/app.js.map'), 'utf8',
  );
  check('公开 map 只保留一套获准出处（无 sourcesContent / names）',
    !publicMapText.includes('sourcesContent') && JSON.parse(publicMapText).names.length === 0);

  run(process.execPath, [
    'tools/metrics.mjs', '--offline', OFFLINE_DIR,
    '--diagnosis', path.join(ROOT, 'diagnostics/diagnosis.json'),
  ]);

  // 公开调试材料累计 ≤ 120 KiB。
  let debugTotal = 0;
  for (const issue of ['R1', 'R2']) {
    for (const entry of ['official', 'community']) {
      debugTotal += fs.statSync(
        path.join(ROOT, `releases/${issue}/${entry}/assets/app.js.map`),
      ).size;
    }
  }
  for (const f of walk(path.join(OFFLINE_DIR, 'stacks'))) debugTotal += fs.statSync(f).size;
  check('公开调试材料累计 ≤ 120 KiB', debugTotal <= 120 * 1024,
    `累计 ${debugTotal} B（${(debugTotal / 1024).toFixed(1)} KiB）`);

  // 共用开放源文件约 72 KiB。
  let sharedBytes = 0;
  for (const f of walk(path.join(ROOT, 'shared'))) sharedBytes += fs.statSync(f).size;
  check('共用开放源文件约 72 KiB', sharedBytes > 68 * 1024 && sharedBytes < 78 * 1024,
    `${sharedBytes} B（${(sharedBytes / 1024).toFixed(1)} KiB）`);

  // 恢复源文件到首次发布状态，保证验证可重复。
  fs.copyFileSync(MAKEUP_PRISTINE, MAKEUP_FILE);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n== 验证完成：${results.length - failed.length}/${results.length} 项通过 ==`);
  if (failed.length > 0) {
    console.error('未通过项：');
    for (const f of failed) console.error(`  ❌ ${f.name} ${f.detail}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\n[run-demo] 失败: ${err.message}`);
  // 尽量恢复源文件。
  if (fs.existsSync(MAKEUP_PRISTINE)) fs.copyFileSync(MAKEUP_PRISTINE, MAKEUP_FILE);
  process.exit(1);
});
