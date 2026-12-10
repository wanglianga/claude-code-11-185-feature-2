#!/usr/bin/env node
/**
 * tools/build-audio.mjs
 *
 * 生成/重建本题的规范音频样本（确定性合成 WAV + 分段裁剪 + 清单）：
 *   node tools/build-audio.mjs
 *
 * 产物在 server/media/（随工程交付，Docker 构建与服务启动也会幂等重建）。
 * 端到端核对脚本 tools/verify-audio.mjs 会先调用本脚本。
 */

import { ensureMediaAssets } from '../server/mediaAssets.mjs';

const manifest = ensureMediaAssets();
let totalBytes = 0;
console.log('[build-audio] 音频素材已生成到 server/media/');
for (const stmt of Object.values(manifest.statements)) {
  totalBytes += stmt.original.bytes;
  console.log(`  ${stmt.id} 原录音 ${stmt.original.bytes} B  sha256=${stmt.original.sha256.slice(0, 12)}…`);
  for (const seg of Object.values(stmt.segments)) {
    totalBytes += seg.bytes;
    console.log(
      `    └─ ${seg.segmentId} 裁剪 ${seg.bytes} B ` +
      `[${seg.startSec.toFixed(1)}-${seg.endSec.toFixed(1)}s] 声标 ${seg.markerFrequencyHz}Hz`,
    );
  }
}
console.log(`[build-audio] 合计 ${totalBytes} B（含原录音与全部裁剪片段），清单 server/media/manifest.json`);
