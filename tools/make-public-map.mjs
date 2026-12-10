/**
 * tools/make-public-map.mjs
 *
 * 公开诊断材料生成器：把 Vite 产出的完整 source map 裁剪为
 * “公开 map”——只保留获准公开出处（shared/ 共用开放组件）的
 * 映射段，丢弃内部源码、入口引导、node_modules 等一切未获准
 * 出处的映射；不带 sourcesContent（获准出处以文件形式随公开
 * 交付单独提供一套）；清空 names，避免内部标识符外泄。
 *
 * 用法：
 *   node tools/make-public-map.mjs <fullMap> <outPublicMap>
 */

import fs from 'node:fs';
import path from 'node:path';
import { decode, encode } from '@jridgewell/sourcemap-codec';

/** 判断一个 source 路径是否属于获准公开出处（共用开放组件）。 */
function isApprovedSource(source) {
  const normalized = source.replace(/\\/g, '/');
  if (normalized.includes('node_modules')) return false;
  return /(^|\/)shared\//.test(normalized);
}

/** 把获准出处路径改写为公开交付中的相对路径（相对于 map 所在目录）。 */
function toPublicSourcePath(source) {
  const normalized = source.replace(/\\/g, '/');
  const idx = normalized.indexOf('shared/');
  const rest = normalized.slice(idx + 'shared/'.length);
  // 公开交付布局：<entry>/assets/app.js.map 与 approved-sources/ 同级相隔两级。
  return `../../approved-sources/${rest}`;
}

/**
 * 生成公开 map。返回 { map, stats }。
 */
export function makePublicMap(fullMap) {
  const mappings = decode(fullMap.mappings);
  const newSources = [];
  const sourceIndexMap = new Map(); // 旧 source 下标 -> 新下标（仅获准出处）

  for (let i = 0; i < fullMap.sources.length; i += 1) {
    if (isApprovedSource(fullMap.sources[i])) {
      sourceIndexMap.set(i, newSources.length);
      newSources.push(toPublicSourcePath(fullMap.sources[i]));
    }
  }

  const newMappings = [];
  let kept = 0;
  let dropped = 0;
  for (const line of mappings) {
    const newLine = [];
    for (const segment of line) {
      if (segment.length < 4) {
        // 无 source 的段（生成代码自有段），不属于获准出处，丢弃。
        dropped += 1;
        continue;
      }
      const [genCol, srcIdx, srcLine, srcCol] = segment;
      const newIdx = sourceIndexMap.get(srcIdx);
      if (newIdx === undefined) {
        dropped += 1;
        continue;
      }
      // 丢弃 name 下标：公开 map 不携带任何标识符表。
      newLine.push([genCol, newIdx, srcLine, srcCol]);
      kept += 1;
    }
    newMappings.push(newLine);
  }

  const map = {
    version: 3,
    file: fullMap.file ?? 'app.js',
    sources: newSources,
    names: [],
    mappings: encode(newMappings),
  };
  return { map, stats: { kept, dropped, approvedSources: newSources.length } };
}

/** 公开 map 的隐私自检：不得出现内部路径、内部源码或标识符表。 */
export function assertPublicMapClean(map) {
  const text = JSON.stringify(map);
  const forbidden = [
    ['sourcesContent', '包含 sourcesContent'],
    ['node_modules', '包含 node_modules 路径'],
    ['/src/', '包含内部 src 路径'],
    ['src\\', '包含内部 src 路径'],
    ['private', '包含私有目录名'],
    ['/workspace', '包含本机绝对路径'],
    ['entries/', '包含入口专用路径'],
  ];
  for (const [needle, why] of forbidden) {
    if (text.includes(needle)) {
      throw new Error(`公开 map 隐私自检失败：${why}（命中 ${needle}）`);
    }
  }
  if (map.names.length !== 0) {
    throw new Error('公开 map 隐私自检失败：names 非空');
  }
}

// 作为脚本直接运行时：node tools/make-public-map.mjs <fullMap> <outPublicMap>
if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , fullMapPath, outPath] = process.argv;
  if (!fullMapPath || !outPath) {
    console.error('用法: node tools/make-public-map.mjs <fullMap> <outPublicMap>');
    process.exit(1);
  }
  const fullMap = JSON.parse(fs.readFileSync(fullMapPath, 'utf8'));
  const { map, stats } = makePublicMap(fullMap);
  assertPublicMapClean(map);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(map));
  console.log(
    `[make-public-map] ${path.basename(outPath)}: 保留 ${stats.kept} 段 / 丢弃 ${stats.dropped} 段，` +
      `获准出处 ${stats.approvedSources} 个`,
  );
}
