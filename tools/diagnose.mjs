/**
 * tools/diagnose.mjs
 *
 * 离线诊断工具：把公开异常栈定位回获准语句。
 *
 * 公开模式（社区维护员离线核对，不访问任何内部站）：
 *   node tools/diagnose.mjs --pkg <公开交付目录> [--stacks a.json,b.json] [--out report.json]
 *
 *   输入栈可以是：
 *    - 完整采集记录（含入口标识、发行批次、消息与帧列表）；
 *    - 历史栈（仅含原入口标识与生成位置，无发行批次）——
 *      工具会在交付目录留存的各次发行中逐一试配，把历史栈
 *      归属到唯一能完整命中的发行，再对到该次发行的获准语句。
 *
 * 私有模式（内部维护员查看完整内部栈，使用私有完整 map）：
 *   node tools/diagnose.mjs --private-map <完整map> --stack <栈.json>
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { decode } from '@jridgewell/sourcemap-codec';

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
    else out._.push(argv[i]);
  }
  return out;
}

/** 解析 V8 栈文本为帧列表（仅保留 app.js 帧）。 */
function parseStackFrames(stack) {
  const frames = [];
  for (const line of String(stack ?? '').split('\n')) {
    const m = /\((https?:\/\/[^)]+):(\d+):(\d+)\)\s*$/.exec(line)
      ?? /(https?:\/\/\S+):(\d+):(\d+)\s*$/.exec(line);
    if (!m || !m[1].includes('/assets/app.js')) continue;
    frames.push({
      file: m[1].slice(m[1].indexOf('/assets/')),
      line: Number(m[2]),
      column: Number(m[3]),
    });
  }
  return frames;
}

/** 规范化一条栈记录：统一为 { entry, issue?, frames }。历史栈只有 positions。 */
function normalizeStack(record) {
  let frames;
  if (Array.isArray(record.frames) && record.frames.length > 0) {
    frames = record.frames;
  } else if (Array.isArray(record.positions) && record.positions.length > 0) {
    frames = record.positions;
  } else {
    frames = parseStackFrames(record.rawStack ?? record.stack);
  }
  return {
    entry: record.entry,
    issue: record.issue ?? null,
    release: record.release ?? null,
    message: record.message ?? null,
    frames: frames.filter((f) => f.file.includes('/assets/app.js')),
  };
}

/** 一个 issue+entry 的 map 缓存条目。 */
class MapEntry {
  constructor(mapPath) {
    this.mapPath = mapPath;
    this.map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
    this.mappings = decode(this.map.mappings);
    this.mapDir = path.dirname(mapPath);
  }

  /**
   * 查找生成位置对应的段。V8 栈列为 1 基，source map 生成列为 0 基，
   * 这里统一按 0 基换算：先精确命中，其次同行内最近前驱段。
   * 返回 { segment, exact, distance }；distance 为换算后列到段首的距离。
   */
  lookup(genLine, genCol1Based) {
    const genCol = genCol1Based - 1;
    const lineSegs = this.mappings[genLine - 1];
    if (!lineSegs || lineSegs.length === 0) {
      return { segment: null, exact: false, distance: null };
    }
    let best = null;
    for (const seg of lineSegs) {
      if (seg[0] === genCol) return { segment: seg, exact: true, distance: 0 };
      if (seg[0] < genCol && (!best || seg[0] > best[0])) best = seg;
    }
    return {
      segment: best,
      exact: false,
      distance: best ? genCol - best[0] : null,
    };
  }
}

/**
 * 对一条栈在某个候选 map 上试配打分。
 * 正确发行上栈列与段首基本对齐（距离 0 或很小）；错配发行上
 * 多个帧会塌缩到行首段（距离数千）。按距离分档打分：
 * 精确 4 分，距离 ≤64 计 3 分，≤512 计 1 分，更远或无段 0 分。
 */
function scoreCandidate(mapEntry, frames) {
  let score = 0;
  for (const f of frames) {
    const { segment, exact, distance } = mapEntry.lookup(f.line, f.column);
    if (!segment) continue;
    if (exact) score += 4;
    else if (distance <= 64) score += 3;
    else if (distance <= 512) score += 1;
  }
  return score;
}

/** 读取获准出处中指定行的语句（公开模式：从交付目录读文件）。 */
function readStatementFromDelivery(pkgDir, mapDir, source, srcLine) {
  const abs = path.resolve(mapDir, source);
  const relToPkg = path.relative(pkgDir, abs);
  if (relToPkg.startsWith('..')) {
    return { statement: null, error: '出处路径越出交付目录' };
  }
  if (!fs.existsSync(abs)) return { statement: null, error: `出处文件缺失: ${source}` };
  const lines = fs.readFileSync(abs, 'utf8').split('\n');
  const text = lines[srcLine - 1];
  return {
    statement: text === undefined ? null : text.trim(),
    sourceFile: path.relative(pkgDir, abs).replace(/\\/g, '/'),
  };
}

/** 公开模式：处理一条栈。forceIssue 非空时跳过归属，直接用指定发行解析。 */
function resolvePublicStack(pkgDir, record, mapCache, forceIssue) {
  const t0 = performance.now();
  const issues = fs
    .readdirSync(path.join(pkgDir, 'releases'))
    .filter((d) => /^R\d+$/.test(d))
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));

  // 1. 归属：在每个候选发行上试配（即使栈自带批次也重新验证）。
  const candidates = [];
  for (const issue of issues) {
    const mapPath = path.join(pkgDir, 'releases', issue, record.entry, 'assets/app.js.map');
    if (!fs.existsSync(mapPath)) continue;
    if (!mapCache.has(mapPath)) mapCache.set(mapPath, new MapEntry(mapPath));
    candidates.push({ issue, score: scoreCandidate(mapCache.get(mapPath), record.frames) });
  }
  candidates.sort((a, b) => b.score - a.score);
  let best = candidates[0];
  if (forceIssue) {
    best = candidates.find((c) => c.issue === forceIssue) ?? best;
  }
  const ambiguous = !forceIssue && candidates.length > 1 && candidates[1].score === best.score;
  if (!best || best.score === 0 || ambiguous) {
    return {
      ...record,
      attributedIssue: null,
      ambiguous: true,
      candidates,
      resolveMs: performance.now() - t0,
      frames: [],
    };
  }

  // 2. 定位：用归属发行的公开 map + 获准出处解析每一帧。
  const mapEntry = mapCache.get(
    path.join(pkgDir, 'releases', best.issue, record.entry, 'assets/app.js.map'),
  );
  const frames = record.frames.map((f) => {
    const { segment, exact } = mapEntry.lookup(f.line, f.column);
    if (!segment) {
      return { generated: f, resolved: null };
    }
    const [, srcIdx, srcLine, srcCol] = segment;
    const source = mapEntry.map.sources[srcIdx];
    const stmt = readStatementFromDelivery(pkgDir, mapEntry.mapDir, source, srcLine + 1);
    return {
      generated: f,
      resolved: {
        source,
        sourceFile: stmt.sourceFile ?? null,
        line: srcLine + 1,
        column: srcCol + 1,
        exact,
        statement: stmt.statement ?? null,
      },
    };
  });

  const manifest = JSON.parse(
    fs.readFileSync(path.join(pkgDir, 'releases', best.issue, 'manifest.json'), 'utf8'),
  );
  return {
    ...record,
    attributedIssue: best.issue,
    attributedRelease: manifest.release,
    claimedIssueMatch: record.issue ? record.issue === best.issue : null,
    ambiguous: false,
    candidates,
    resolveMs: performance.now() - t0,
    frames,
  };
}

/** 私有模式：用完整 map（含 sourcesContent）解析完整内部栈。 */
function resolvePrivateStack(privateMapPath, record) {
  const t0 = performance.now();
  const mapEntry = new MapEntry(privateMapPath);
  const frames = record.frames.map((f) => {
    const { segment, exact } = mapEntry.lookup(f.line, f.column);
    if (!segment) return { generated: f, resolved: null };
    const [, srcIdx, srcLine, srcCol] = segment;
    const source = mapEntry.map.sources[srcIdx];
    const content = mapEntry.map.sourcesContent?.[srcIdx];
    const statement = content ? (content.split('\n')[srcLine] ?? '').trim() : null;
    return {
      generated: f,
      resolved: {
        source,
        line: srcLine + 1,
        column: srcCol + 1,
        exact,
        statement,
      },
    };
  });
  return { ...record, resolveMs: performance.now() - t0, frames };
}

function printStackReport(result) {
  const head = result.message ? `「${result.message}」` : '(历史栈)';
  console.log(
    `\n[diagnose] ${result.entry} ${head}` +
      `${result.attributedIssue ? ` → 归属 ${result.attributedIssue}（${result.attributedRelease}）` : ''}` +
      `  定位耗时 ${result.resolveMs.toFixed(1)}ms`,
  );
  for (const f of result.frames) {
    if (!f.resolved) {
      console.log(`  ${f.generated.file}:${f.generated.line}:${f.generated.column}  →  (无获准出处映射)`);
      continue;
    }
    const r = f.resolved;
    console.log(
      `  ${f.generated.file}:${f.generated.line}:${f.generated.column}  →  ` +
        `${r.source}:${r.line}:${r.column}${r.exact ? '' : ' (近似)'}`,
    );
    if (r.statement) console.log(`      ${r.statement.slice(0, 96)}`);
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args['private-map']) {
    // 私有模式：完整内部栈。
    const record = normalizeStack(JSON.parse(fs.readFileSync(args.stack, 'utf8')));
    const result = resolvePrivateStack(args['private-map'], record);
    printStackReport(result);
    if (args.out) fs.writeFileSync(args.out, JSON.stringify(result, null, 2));
    return;
  }

  // 公开模式：离线核对。
  const pkgDir = path.resolve(args.pkg ?? '.');
  let stackFiles = [];
  if (args.stacks) {
    stackFiles = args.stacks.split(',').map((s) => path.resolve(s.trim()));
  } else {
    const dir = path.join(pkgDir, 'stacks');
    stackFiles = fs.readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => path.join(dir, f));
  }
  const mapCache = new Map();
  const forceIssue = args['force-issue'] ?? null;
  const results = stackFiles.map((file) => {
    const record = normalizeStack(JSON.parse(fs.readFileSync(file, 'utf8')));
    const result = resolvePublicStack(pkgDir, record, mapCache, forceIssue);
    result.stackFile = path.basename(file);
    printStackReport(result);
    return result;
  });
  if (args.out) {
    fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(results, null, 2));
  }
}

main();
