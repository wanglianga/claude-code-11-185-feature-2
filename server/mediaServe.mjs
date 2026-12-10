/**
 * server/mediaServe.mjs
 *
 * WAV 媒体的 HTTP 应答辅助：
 *  - 支持 Range（206 Partial Content + Content-Range），供播放器拖动；
 *  - 支持 ETag / Last-Modified 条件请求（304）；
 *  - 缓存策略由调用方按许可状态决定：公开裁剪片段使用
 *    `no-store`（同意敏感媒体不落地缓存，撤回后任何缓存恢复路径
 *    都回源并被实时授权拦截）；主持端原录音 `private, no-store`。
 *
 * 授权判断不在本模块：路由层先确认段落当前许可状态，再调用本函数。
 */

import fs from 'node:fs';
import crypto from 'node:crypto';

export function sendWavFile(req, res, file, options = {}) {
  const stat = fs.statSync(file);
  const etagToken = options.etagToken ?? `${file}:${stat.size}:${Math.round(stat.mtimeMs)}`;
  const etag = `"${crypto.createHash('sha256').update(etagToken).digest('hex').slice(0, 20)}"`;

  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('ETag', etag);
  res.setHeader('Last-Modified', stat.mtime.toUTCString());
  res.setHeader('Cache-Control', options.cacheControl ?? 'public, max-age=0, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // 条件请求：仅当 ETag 完全一致才 304。ETag 令牌包含陈述修订号 rev，
  // 撤回导致 rev 变化后旧 ETag 不再匹配；且路由层对撤回段直接 410。
  const ifNoneMatch = req.headers['if-none-match'];
  if (ifNoneMatch && ifNoneMatch === etag) {
    res.status(304).end();
    return;
  }
  const ifModifiedSince = req.headers['if-modified-since'];
  if (!ifNoneMatch && ifModifiedSince) {
    const imsTime = Date.parse(ifModifiedSince);
    if (!Number.isNaN(imsTime) && imsTime >= Math.floor(stat.mtime.getTime() / 1000) * 1000) {
      res.status(304).end();
      return;
    }
  }

  const total = stat.size;
  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    let start = match[1] ? Number(match[1]) : 0;
    let end = match[2] ? Number(match[2]) : total - 1;
    if (!Number.isFinite(start) || start < 0) start = 0;
    if (!Number.isFinite(end) || end >= total) end = total - 1;
    if (start > end || start >= total) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', end - start + 1);
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).json({ error: '媒体读取失败' });
      else res.destroy();
    });
    stream.pipe(res);
    return;
  }

  res.setHeader('Content-Length', total);
  const stream = fs.createReadStream(file);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).json({ error: '媒体读取失败' });
    else res.destroy();
  });
  stream.pipe(res);
}
