/**
 * tools/assemble-offline.mjs
 *
 * 组装“另一个离线环境”：把两边可取得的公开诊断资料复制到
 * 独立目录，供离线定位使用。目录中只包含公开交付与公开栈，
 * 不含任何私有资料（private-maps/、build/ 不会进入）。
 *
 *   node tools/assemble-offline.mjs [--out /tmp/hearing-offline]
 *
 * 目录布局：
 *   releases/R1/…  releases/R2/…   两次发行的公开交付
 *   stacks/current-official.json      当前发行的完整采集栈
 *   stacks/current-community.json
 *   stacks/historical-official.json   历史栈：仅原入口标识+生成位置
 *   stacks/historical-community.json
 *   stacks/index.json                 交错排列的核对顺序
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const RELEASES = path.join(ROOT, 'releases');
const STACKS = path.join(ROOT, 'diagnostics/stacks');

function parseOut() {
  const i = process.argv.indexOf('--out');
  return i >= 0 ? path.resolve(process.argv[i + 1]) : path.join(ROOT, 'offline-env');
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const s = path.join(src, name);
    const d = path.join(dest, name);
    if (fs.statSync(s).isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function main() {
  const out = parseOut();
  fs.rmSync(out, { recursive: true, force: true });

  // 1. 复制各次发行的公开交付。
  const issues = fs.readdirSync(RELEASES).filter((d) => /^R\d+$/.test(d)).sort();
  for (const issue of issues) {
    copyDir(path.join(RELEASES, issue), path.join(out, 'releases', issue));
  }
  const current = issues[issues.length - 1];
  const previous = issues[issues.length - 2];
  if (!current || !previous) {
    throw new Error('至少需要两次发行（R1、R2）才能组装离线环境');
  }

  // 2. 整理公开栈：当前栈（完整）+ 历史栈（仅入口标识+生成位置）。
  const stacksOut = path.join(out, 'stacks');
  fs.mkdirSync(stacksOut, { recursive: true });
  for (const entry of ['official', 'community']) {
    const cur = JSON.parse(fs.readFileSync(path.join(STACKS, `${current}-${entry}.json`), 'utf8'));
    fs.writeFileSync(
      path.join(stacksOut, `current-${entry}.json`),
      JSON.stringify(cur, null, 2),
    );
    const hist = JSON.parse(fs.readFileSync(path.join(STACKS, `${previous}-${entry}.json`), 'utf8'));
    // 历史栈只保留原入口标识与生成位置。
    const stripped = {
      entry: hist.entry,
      positions: hist.frames.map((f) => ({
        file: f.file,
        line: f.line,
        column: f.column,
      })),
    };
    fs.writeFileSync(
      path.join(stacksOut, `historical-${entry}.json`),
      JSON.stringify(stripped, null, 2),
    );
  }

  // 3. 交错排列的核对顺序：当前与历史、两个入口交错加入。
  const order = [
    'current-official.json',
    'historical-community.json',
    'current-community.json',
    'historical-official.json',
  ];
  fs.writeFileSync(
    path.join(stacksOut, 'index.json'),
    JSON.stringify({ order }, null, 2),
  );

  fs.writeFileSync(
    path.join(out, 'README.txt'),
    [
      '听证公开交付 · 离线核对环境',
      '',
      '本目录是从两边（官方站 / 社区自托管页）可取得的公开诊断资料，',
      '已脱离任何站点，可完全离线核对：',
      '  node tools/diagnose.mjs --pkg 本目录',
      '',
      '目录中不含内部站资料；核对过程不访问内部站。',
    ].join('\n'),
  );

  console.log(`[assemble-offline] 离线环境已组装到 ${out}`);
  console.log(`[assemble-offline] 发行: ${issues.join(', ')}; 栈核对顺序: ${order.join(' → ')}`);
}

main();
