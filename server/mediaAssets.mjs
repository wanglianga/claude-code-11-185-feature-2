/**
 * server/mediaAssets.mjs
 *
 * 媒体素材落盘与清单：
 *   server/media/<originalFile>          完整原录音（仅主持端令牌可调阅）
 *   server/media/clips/<segmentId>.wav   单句裁剪片段（公开媒体端点只发这些）
 *   server/media/manifest.json           字节数 / sha256 / 时间轴清单
 *
 * 服务启动与 tools/build-audio.mjs 都调用 ensureMediaAssets()，
 * 保证 Docker 全新拷贝或素材缺失时也能确定性重建。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { STATEMENT_FIXTURES } from './statementFixture.mjs';
import { buildStatementMedia } from './mediaGenerator.mjs';

export const MEDIA_DIR = path.resolve('server/media');
export const CLIP_DIR = path.join(MEDIA_DIR, 'clips');
export const MANIFEST_FILE = path.join(MEDIA_DIR, 'manifest.json');

export function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function fileInfo(file) {
  const buf = fs.readFileSync(file);
  return { bytes: buf.length, sha256: sha256Buffer(buf) };
}

/** 生成（或幂等重建）全部音频素材并返回清单对象。 */
export function ensureMediaAssets() {
  fs.mkdirSync(CLIP_DIR, { recursive: true });
  const manifest = {
    generatedAt: new Date().toISOString(),
    sampleRate: 22050,
    format: 'pcm-s16le-mono-wav',
    statements: {},
  };

  for (const statement of STATEMENT_FIXTURES) {
    const { original, clips } = buildStatementMedia(statement);
    const originalPath = path.join(MEDIA_DIR, statement.originalFile);
    fs.writeFileSync(originalPath, original);

    const entry = {
      id: statement.id,
      originalFile: statement.originalFile,
      original: { ...fileInfo(originalPath), path: originalPath },
      segments: {},
    };

    for (const segment of statement.segments) {
      const clipPath = path.join(CLIP_DIR, `${segment.id}.wav`);
      const clipBuf = clips.get(segment.id);
      fs.writeFileSync(clipPath, clipBuf);
      entry.segments[segment.id] = {
        segmentId: segment.id,
        clipFile: path.relative(MEDIA_DIR, clipPath).replace(/\\/g, '/'),
        startSec: segment.startSec,
        endSec: segment.endSec,
        markerFrequencyHz: segment.marker.frequencyHz,
        ...fileInfo(clipPath),
      };
    }
    manifest.statements[statement.id] = entry;
  }

  fs.writeFileSync(MANIFEST_FILE, JSON.stringify(manifest, null, 2));
  return manifest;
}

/** 读取已落盘清单；不存在则先构建。 */
export function readMediaManifest() {
  if (!fs.existsSync(MANIFEST_FILE)) return ensureMediaAssets();
  return JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
}

/** 按 segmentId 取裁剪文件绝对路径（不做授权判断，授权在路由层）。 */
export function clipPathForSegment(segmentId) {
  return path.join(CLIP_DIR, `${segmentId}.wav`);
}

/** 按陈述 id 取原录音绝对路径。 */
export function originalPathForStatement(statementId) {
  const statement = STATEMENT_FIXTURES.find((s) => s.id === statementId);
  if (!statement) return null;
  return path.join(MEDIA_DIR, statement.originalFile);
}
