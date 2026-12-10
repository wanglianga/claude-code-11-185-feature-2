/**
 * server/publish.mjs
 *
 * 改发管线：把新获准补开听证日写入共用开放数据源，
 * 递增发行号，并调用构建管线重建两个公开入口与主持端。
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const RELEASES_DIR = path.resolve('releases');
const CURRENT_FILE = path.join(RELEASES_DIR, 'current.json');
const MAKEUP_FILE = path.resolve('shared/date/approvedMakeupDates.ts');

/** 当前发行信息；首次发布前返回 null。 */
export function currentRelease() {
  if (!fs.existsSync(CURRENT_FILE)) return null;
  return JSON.parse(fs.readFileSync(CURRENT_FILE, 'utf8'));
}

/** 下一个发行批次号：R1、R2、R3… */
export function nextIssue() {
  let max = 0;
  if (fs.existsSync(RELEASES_DIR)) {
    for (const name of fs.readdirSync(RELEASES_DIR)) {
      const m = /^R(\d+)$/.exec(name);
      if (m) max = Math.max(max, Number(m[1]));
    }
  }
  return `R${max + 1}`;
}

/** 递增修订号：1.0.0 -> 1.0.1。 */
function bumpPatch(release) {
  const parts = String(release).split('.').map(Number);
  while (parts.length < 3) parts.push(0);
  parts[2] += 1;
  return parts.join('.');
}

/** 把新获准补开听证日追加到共用开放数据源，并在横幅中追加改发记录。 */
export function applyMakeupDate(makeupDate, note, issue, release) {
  const iso = String(makeupDate ?? '').trim();
  let source = fs.readFileSync(MAKEUP_FILE, 'utf8');
  let changed = false;
  if (iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      throw new Error(`补开听证日格式不正确: ${iso}`);
    }
    if (!source.includes(`'${iso}'`)) {
      const comment = note ? ` // ${note}` : ' // 主持端改发时追加';
      source = source.replace(/\]\);/, `  '${iso}',${comment}\n]);`);
      changed = true;
    }
  }
  // 每次改发都在 @license 横幅中追加一行发行记录。横幅会进入
  // 产物（保留法律注释），因此每次改发都会使后续共用组件的
  // 生成位置整体偏移，历史栈只能对到其所属发行的内容。
  const record = ` * - ${issue} ${release} ${note || '改发'}`;
  if (!source.includes(record)) {
    source = source.replace(/( \* 改发记录（每次改发追加一行，本横幅随之增长）：\n)/, `$1${record}\n`);
    changed = true;
  }
  if (changed) fs.writeFileSync(MAKEUP_FILE, source);
  return changed;
}

/** 运行一次改发：返回 { issue, release, log }。 */
export async function runPublish({ makeupDate, note }) {
  const issue = nextIssue();
  const current = currentRelease();
  const release = current ? bumpPatch(current.release) : '1.0.0';
  const changed = applyMakeupDate(makeupDate, note, issue, release);
  const args = ['tools/build-release.mjs', '--issue', issue, '--release', release];
  const log = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('exit', (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`构建管线退出码 ${code}\n${out}`));
    });
  });
  return { issue, release, changed, log };
}
