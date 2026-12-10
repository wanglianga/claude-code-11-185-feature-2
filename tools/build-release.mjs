/**
 * tools/build-release.mjs
 *
 * 发布构建管线（可重建）：
 *   node tools/build-release.mjs --issue R1 --release 1.0.0
 *
 * 步骤：
 *  1. 依次构建三个入口：official（官方站）、community（社区自托管页）、
 *     host（主持端内部站）。两个公开入口发行号相同、脚本文件名相同。
 *  2. 组装公开交付 releases/<issue>/：
 *       official/    index.html + assets/app.js(+css) + 公开 map
 *       community/   同上（文件名完全相同）
 *       approved-sources/  共用开放源文件一套（获准出处，两入口共用）
 *       manifest.json
 *  3. 完整 map（含内部源码与行信息）移入 private-maps/<issue>/，
 *     仅供内部维护员，绝不进入公开交付。
 *  4. 隐私自检：公开交付中不得出现内部路径、内部源码、sourcesContent。
 *  5. 更新 releases/current.json。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { makePublicMap, assertPublicMapClean } from './make-public-map.mjs';

const ROOT = process.cwd();
const BUILD_DIR = path.join(ROOT, 'build');
const RELEASES_DIR = path.join(ROOT, 'releases');
const PRIVATE_MAPS_DIR = path.join(ROOT, 'private-maps');
const SHARED_DIR = path.join(ROOT, 'shared');

const PUBLIC_ENTRIES = ['official', 'community'];
const ALL_ENTRIES = [...PUBLIC_ENTRIES, 'host'];

function parseArgs() {
  const args = process.argv.slice(2);
  const out = { issue: '', release: '' };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--issue') out.issue = args[++i];
    else if (args[i] === '--release') out.release = args[++i];
  }
  if (!out.issue || !out.release) {
    console.error('用法: node tools/build-release.mjs --issue R1 --release 1.0.0');
    process.exit(1);
  }
  return out;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const s = path.join(src, name);
    const d = path.join(dest, name);
    if (fs.statSync(s).isDirectory()) copyDir(s, d);
    else copyFile(s, d);
  }
}

function* walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** 运行一次 vite 构建。 */
function buildEntry(entry, issue, release) {
  const outDir = path.join(BUILD_DIR, issue, entry);
  fs.rmSync(outDir, { recursive: true, force: true });
  const res = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', outDir, '--emptyOutDir'],
    {
      cwd: ROOT,
      env: { ...process.env, ENTRY: entry, ISSUE: issue, RELEASE: release },
      encoding: 'utf8',
    },
  );
  if (res.status !== 0) {
    process.stderr.write(res.stdout ?? '');
    process.stderr.write(res.stderr ?? '');
    throw new Error(`vite 构建失败: ${entry}`);
  }
  // vite 以 entries/<entry>.html 为输入，产物在 <outDir>/entries/<entry>.html，
  // 规整为 <outDir>/index.html。
  const html = path.join(outDir, 'entries', `${entry}.html`);
  if (fs.existsSync(html)) {
    fs.renameSync(html, path.join(outDir, 'index.html'));
    fs.rmdirSync(path.join(outDir, 'entries'));
  }
  return outDir;
}

/** 组装一个公开入口的交付目录。 */
function assemblePublicEntry(buildDir, deliveryDir) {
  fs.mkdirSync(path.join(deliveryDir, 'assets'), { recursive: true });
  copyFile(path.join(buildDir, 'index.html'), path.join(deliveryDir, 'index.html'));
  copyFile(
    path.join(buildDir, 'assets/app.js'),
    path.join(deliveryDir, 'assets/app.js'),
  );
  const css = path.join(buildDir, 'assets/app.css');
  if (fs.existsSync(css)) {
    copyFile(css, path.join(deliveryDir, 'assets/app.css'));
  }
  // 完整 map -> 公开 map（仅获准出处）。
  const fullMap = JSON.parse(
    fs.readFileSync(path.join(buildDir, 'assets/app.js.map'), 'utf8'),
  );
  const { map, stats } = makePublicMap(fullMap);
  assertPublicMapClean(map);
  fs.writeFileSync(
    path.join(deliveryDir, 'assets/app.js.map'),
    JSON.stringify(map),
  );
  return stats;
}

/** 公开交付隐私自检：任何文件都不得包含内部痕迹。 */
function assertDeliveryClean(deliveryDir) {
  for (const file of walk(deliveryDir)) {
    const rel = path.relative(deliveryDir, file).replace(/\\/g, '/');
    if (rel.startsWith('approved-sources/')) continue; // 获准出处本身
    const text = fs.readFileSync(file, 'utf8');
    for (const needle of ['sourcesContent', 'src/private', 'private-maps', '/workspace/185']) {
      if (text.includes(needle)) {
        throw new Error(`公开交付隐私自检失败：${rel} 命中 ${needle}`);
      }
    }
  }
}

function main() {
  const { issue, release } = parseArgs();
  const t0 = Date.now();
  console.log(`[build-release] 发行批次 ${issue}，发行号 ${release}`);

  // 1. 构建三个入口。
  const buildDirs = {};
  for (const entry of ALL_ENTRIES) {
    buildDirs[entry] = buildEntry(entry, issue, release);
    console.log(`[build-release] 已构建入口 ${entry}`);
  }

  // 2. 组装公开交付。
  const deliveryDir = path.join(RELEASES_DIR, issue);
  fs.rmSync(deliveryDir, { recursive: true, force: true });
  const mapStats = {};
  for (const entry of PUBLIC_ENTRIES) {
    mapStats[entry] = assemblePublicEntry(
      buildDirs[entry],
      path.join(deliveryDir, entry),
    );
    console.log(
      `[build-release] 公开 map ${entry}: 保留 ${mapStats[entry].kept} 段 / ` +
        `丢弃 ${mapStats[entry].dropped} 段`,
    );
  }

  // 获准出处：共用开放源文件一套，两个入口共用。
  copyDir(SHARED_DIR, path.join(deliveryDir, 'approved-sources'));

  // 3. 完整 map 移入私有区（含 host 内部构建的 map）。
  const privateDir = path.join(PRIVATE_MAPS_DIR, issue);
  fs.mkdirSync(privateDir, { recursive: true });
  for (const entry of ALL_ENTRIES) {
    copyFile(
      path.join(buildDirs[entry], 'assets/app.js.map'),
      path.join(privateDir, `${entry}.app.js.map`),
    );
  }

  // 4. manifest。
  const manifest = {
    issue,
    release,
    publishedAt: new Date().toISOString(),
    entries: {},
    approvedSources: [],
  };
  for (const entry of PUBLIC_ENTRIES) {
    const entryDir = path.join(deliveryDir, entry);
    const files = {};
    for (const file of walk(entryDir)) {
      const rel = path.relative(entryDir, file).replace(/\\/g, '/');
      files[rel] = { bytes: fs.statSync(file).size, sha256: sha256(file) };
    }
    manifest.entries[entry] = files;
  }
  const asDir = path.join(deliveryDir, 'approved-sources');
  for (const file of walk(asDir)) {
    const rel = path.relative(asDir, file).replace(/\\/g, '/');
    manifest.approvedSources.push({
      path: rel,
      bytes: fs.statSync(file).size,
      sha256: sha256(file),
    });
  }
  fs.writeFileSync(
    path.join(deliveryDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
  );

  // 5. 隐私自检 + current.json。
  assertDeliveryClean(deliveryDir);
  fs.writeFileSync(
    path.join(RELEASES_DIR, 'current.json'),
    JSON.stringify({ issue, release, publishedAt: manifest.publishedAt }, null, 2),
  );

  const sharedBytes = manifest.approvedSources.reduce((s, f) => s + f.bytes, 0);
  console.log(
    `[build-release] 完成 ${issue}（${release}）：获准出处 ${manifest.approvedSources.length} 个文件 ` +
      `共 ${sharedBytes} 字节，耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
}

main();
