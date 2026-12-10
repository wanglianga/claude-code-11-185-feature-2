/**
 * tools/metrics.mjs
 *
 * 指标汇总：两边资料量、共用内容量、公开调试材料累计、
 * 离线定位等待、实际办理记录。输出 diagnostics/metrics-report.md。
 *
 *   node tools/metrics.mjs [--offline offline-env] [--diagnosis diagnostics/diagnosis.json]
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const RELEASES = path.join(ROOT, 'releases');
const PRIVATE_MAPS = path.join(ROOT, 'private-maps');
const SHARED = path.join(ROOT, 'shared');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

function* walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

function dirBytes(dir) {
  let total = 0;
  for (const f of walk(dir)) total += fs.statSync(f).size;
  return total;
}

function fmt(bytes) {
  return `${bytes} B（${(bytes / 1024).toFixed(1)} KiB）`;
}

function main() {
  const offlineDir = path.resolve(arg('offline', 'offline-env'));
  const diagnosisFile = arg('diagnosis', 'diagnostics/diagnosis.json');
  const lines = [];
  const out = (s) => { lines.push(s); console.log(s); };

  out('# 听证双入口发布 · 验证指标报告');
  out('');
  out(`生成时间：${new Date().toISOString()}`);
  out('');

  // —— 两边资料量 ——
  out('## 两边资料量（各入口每次发行的交付字节，解包后实际字节）');
  out('');
  out('| 发行 | 入口 | app.js | 公开 map | index.html+css | 入口合计 | 内部完整 map（私有） |');
  out('| --- | --- | ---: | ---: | ---: | ---: | ---: |');
  const issues = fs.readdirSync(RELEASES).filter((d) => /^R\d+$/.test(d)).sort();
  for (const issue of issues) {
    for (const entry of ['official', 'community']) {
      const dir = path.join(RELEASES, issue, entry);
      const js = fs.statSync(path.join(dir, 'assets/app.js')).size;
      const map = fs.statSync(path.join(dir, 'assets/app.js.map')).size;
      const html = fs.statSync(path.join(dir, 'index.html')).size;
      const cssPath = path.join(dir, 'assets/app.css');
      const css = fs.existsSync(cssPath) ? fs.statSync(cssPath).size : 0;
      const priv = fs.statSync(path.join(PRIVATE_MAPS, issue, `${entry}.app.js.map`)).size;
      out(`| ${issue} | ${entry} | ${js} | ${map} | ${html + css} | ${dirBytes(dir)} | ${priv}（不公开） |`);
    }
  }
  out('');

  // —— 共用内容量 ——
  out('## 共用内容量（获准出处，两个入口共用一套）');
  out('');
  const sharedBytes = dirBytes(SHARED);
  const sharedFiles = [...walk(SHARED)].length;
  out(`- 共用开放源文件（shared/）：${sharedFiles} 个文件，共 ${fmt(sharedBytes)}`);
  for (const issue of issues) {
    const asDir = path.join(RELEASES, issue, 'approved-sources');
    out(`- ${issue} 获准出处（approved-sources/）：${[...walk(asDir)].length} 个文件，共 ${fmt(dirBytes(asDir))}`);
  }
  out('- 公开交付只保留这一套获准出处，官方站与社区自托管页共用，不随入口重复。');
  out('');

  // —— 公开调试材料累计 ——
  out('## 公开调试材料累计（公开 map + 公开栈，解包后实际字节，重复文件分别计入）');
  out('');
  let debugTotal = 0;
  const debugRows = [];
  for (const issue of issues) {
    for (const entry of ['official', 'community']) {
      const mapPath = path.join(RELEASES, issue, entry, 'assets/app.js.map');
      const bytes = fs.statSync(mapPath).size;
      debugTotal += bytes;
      debugRows.push([`releases/${issue}/${entry}/assets/app.js.map`, bytes]);
    }
  }
  const stacksDir = path.join(offlineDir, 'stacks');
  if (fs.existsSync(stacksDir)) {
    for (const f of fs.readdirSync(stacksDir).sort()) {
      const bytes = fs.statSync(path.join(stacksDir, f)).size;
      debugTotal += bytes;
      debugRows.push([`offline-env/stacks/${f}`, bytes]);
    }
  }
  out('| 材料 | 字节 |');
  out('| --- | ---: |');
  for (const [name, bytes] of debugRows) out(`| ${name} | ${bytes} |`);
  out(`| **累计** | **${debugTotal}** |`);
  out('');
  const budget = 120 * 1024;
  out(`- 预算：≤ 120 KiB（${budget} B）；实际累计 ${fmt(debugTotal)}，${debugTotal <= budget ? '**达标**' : '**超支！**'}`);
  out('- 说明：获准出处（约 72 KiB 共用开放源文件）属发布内容，不计入公开调试材料。');
  out('');

  // —— 离线定位等待 ——
  out('## 离线定位等待（离线环境内逐栈定位耗时）');
  out('');
  if (fs.existsSync(diagnosisFile)) {
    const diagnosis = JSON.parse(fs.readFileSync(diagnosisFile, 'utf8'));
    out('| 栈 | 入口 | 归属发行 | 定位耗时 |');
    out('| --- | --- | --- | ---: |');
    for (const r of diagnosis) {
      out(`| ${r.stackFile} | ${r.entry} | ${r.attributedIssue ?? '（歧义）'}（${r.attributedRelease ?? '-'}） | ${r.resolveMs.toFixed(1)} ms |`);
    }
    const total = diagnosis.reduce((s, r) => s + r.resolveMs, 0);
    out(`- 合计等待：${total.toFixed(1)} ms（${diagnosis.length} 条栈，纯本地文件解析，无网络访问）`);
  } else {
    out(`（未找到 ${diagnosisFile}，先运行 npm run verify）`);
  }
  out('');

  // —— 实际办理记录 ——
  out('## 实际办理记录（申请与答复）');
  out('');
  const dbFile = path.join(ROOT, 'data/db.json');
  if (fs.existsSync(dbFile)) {
    const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    out('| 意见 | 入口议项 | 状态 | 提交时间 | 答复公示 |');
    out('| --- | --- | --- | --- | --- |');
    for (const op of db.opinions) {
      out(`| ${op.id}（${op.nickname}） | ${op.agendaId} | ${op.status} | ${op.submittedAt} | ${op.reply?.publishedAt ?? '—'} |`);
    }
    const replied = db.opinions.filter((o) => o.status === 'replied').length;
    out(`- 共受理并办理 ${db.opinions.length} 条意见，其中 ${replied} 条已答复并获准公示。`);
  }
  const current = JSON.parse(fs.readFileSync(path.join(RELEASES, 'current.json'), 'utf8'));
  out(`- 当前发行：${current.issue}（发行号 ${current.release}），改发时间 ${current.publishedAt}`);
  out('');

  fs.mkdirSync(path.join(ROOT, 'diagnostics'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'diagnostics/metrics-report.md'), lines.join('\n'));
  console.log('\n[metrics] 报告已写入 diagnostics/metrics-report.md');
}

main();
