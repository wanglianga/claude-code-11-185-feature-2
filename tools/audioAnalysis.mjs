/**
 * tools/audioAnalysis.mjs
 *
 * 纯 Node 的 WAV 读取与声标识别（不依赖 numpy/ffmpeg）：
 *  - readWav：读取 16-bit PCM 单声道 WAV（本项目合成样本与 Chromium
 *    WebAudio 录制回传的 WAV 都是该格式）；
 *  - goertzelMagnitude：Goertzel 算法求某频率在指定区间的幅度；
 *  - detectMarkerWindows：按 250ms 窗 / 50ms 步进扫描，给出每个候选
 *    声标频率真实出现的时间窗与峰值幅度。
 *
 * 被 tools/verify-audio.mjs 用于核对“实际播放并录下的声音”。
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** 读取 16-bit PCM 单声道 WAV，返回采样与采样率。 */
export function readWav(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`不是 WAV 文件: ${file}`);
  }
  const sampleRate = buf.readUInt32LE(24);
  // 遍历 chunk 找 data（兼容可能的额外 chunk）。
  let offset = 12;
  let dataOffset = -1;
  let dataLength = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'data') {
      dataOffset = offset + 8;
      dataLength = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataOffset < 0) throw new Error(`WAV 缺少 data chunk: ${file}`);
  const frames = Math.min(dataLength, buf.length - dataOffset) / 2;
  const samples = new Float32Array(Math.floor(frames));
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = buf.readInt16LE(dataOffset + i * 2) / 32768;
  }
  return { sampleRate, samples, durationSec: samples.length / sampleRate };
}

/**
 * Goertzel 幅度（归一化到 0..1 量级）。
 * 对区间 [startSec, endSec) 计算；不传则整段。
 */
export function goertzelMagnitude(samples, sampleRate, frequencyHz, startSec = 0, endSec = null) {
  const start = Math.max(0, Math.round(startSec * sampleRate));
  const stop = endSec == null ? samples.length : Math.min(samples.length, Math.round(endSec * sampleRate));
  const n = Math.max(1, stop - start);
  const k = Math.round((frequencyHz / sampleRate) * n);
  const omega = (2 * Math.PI * k) / n;
  const coeff = 2 * Math.cos(omega);
  let s1 = 0;
  let s2 = 0;
  // 加 Hann 窗降低频谱泄漏。
  for (let i = 0; i < n; i += 1) {
    const x = samples[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1 || 1)));
    const s0 = x + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return Math.sqrt(power) / n;
}

/** 区间 RMS。 */
export function rms(samples, sampleRate, startSec = 0, endSec = null) {
  const start = Math.max(0, Math.round(startSec * sampleRate));
  const stop = endSec == null ? samples.length : Math.min(samples.length, Math.round(endSec * sampleRate));
  let sum = 0;
  for (let i = start; i < stop; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, stop - start));
}

/**
 * 扫描候选频率，返回每个频率检出的时间窗列表。
 * 判定：窗内 Goertzel 幅度 >= max(0.08, 该频率全段峰值 * 0.45)，
 * 且明显高于相邻参考频带（保证是该声标而非漏能）。
 */
export function detectMarkerWindows(wav, frequenciesHz, opts = {}) {
  const winSec = opts.windowSec ?? 0.25;
  const hopSec = opts.hopSec ?? 0.05;
  const { sampleRate, samples, durationSec } = wav;
  const results = {};

  for (const freq of frequenciesHz) {
    const frames = [];
    for (let t = 0; t + winSec <= durationSec + 1e-6; t += hopSec) {
      const mag = goertzelMagnitude(samples, sampleRate, freq, t, t + winSec);
      const neighbor = Math.max(
        goertzelMagnitude(samples, sampleRate, freq * 0.82, t, t + winSec),
        goertzelMagnitude(samples, sampleRate, freq * 1.18, t, t + winSec),
      );
      frames.push({ t, mag, neighbor });
    }
    const peak = Math.max(...frames.map((f) => f.mag), 0);
    const threshold = Math.max(0.06, peak * 0.4);
    const windows = [];
    let open = null;
    for (const f of frames) {
      const hit = f.mag >= threshold && f.mag >= f.neighbor * 1.6;
      if (hit && !open) open = { start: f.t, peak: f.mag, peakAt: f.t };
      if (hit && open && f.mag > open.peak) { open.peak = f.mag; open.peakAt = f.t; }
      if (!hit && open) {
        if (f.t - open.start >= 0.12) windows.push({ startSec: open.start, endSec: f.t + winSec, peakMagnitude: open.peak });
        open = null;
      }
    }
    if (open) windows.push({ startSec: open.start, endSec: Math.min(durationSec, open.start + winSec + 0.3), peakMagnitude: open.peak });
    // 合并相邻窗。
    const merged = [];
    for (const w of windows) {
      const last = merged[merged.length - 1];
      if (last && w.startSec <= last.endSec + 0.1) {
        last.endSec = Math.max(last.endSec, w.endSec);
        last.peakMagnitude = Math.max(last.peakMagnitude, w.peakMagnitude);
      } else merged.push({ ...w });
    }
    results[freq] = { peakMagnitude: peak, windows: merged };
  }
  return results;
}

/** 简易能量活动段（真实有声区间），用于报告“真实声段”。 */
export function detectActivitySegments(wav, opts = {}) {
  const winSec = opts.windowSec ?? 0.1;
  const hopSec = opts.hopSec ?? 0.05;
  const { sampleRate, samples, durationSec } = wav;
  const levels = [];
  for (let t = 0; t + winSec <= durationSec + 1e-6; t += hopSec) {
    levels.push({ t, r: rms(samples, sampleRate, t, t + winSec) });
  }
  const sorted = [...levels.map((l) => l.r)].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)] ?? 0;
  const threshold = Math.max(0.012, floor * 3);
  const segments = [];
  let open = null;
  for (const l of levels) {
    const active = l.r >= threshold;
    if (active && !open) open = { startSec: l.t, endSec: l.t + winSec, maxRms: l.r };
    if (active && open) { open.endSec = l.t + winSec; open.maxRms = Math.max(open.maxRms, l.r); }
    if (!active && open) {
      if (open.endSec - open.startSec >= 0.15) segments.push(open);
      open = null;
    }
  }
  if (open) segments.push(open);
  return segments;
}

// 直接运行：node tools/audioAnalysis.mjs <wav> [freq,...]
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const file = process.argv[2];
  const freqs = (process.argv[3] ?? '523.25,659.25,783.99,880,1046.5').split(',').map(Number);
  const wav = readWav(file);
  console.log(`WAV ${file}: ${wav.sampleRate}Hz ${wav.durationSec.toFixed(2)}s ${wav.samples.length} samples`);
  const markers = detectMarkerWindows(wav, freqs);
  for (const [f, r] of Object.entries(markers)) {
    console.log(`  声标 ${f}Hz peak=${r.peakMagnitude.toFixed(4)} 窗口=${r.windows.length}`);
    for (const w of r.windows) {
      console.log(`    ${w.startSec.toFixed(2)}-${w.endSec.toFixed(2)}s peak=${w.peakMagnitude.toFixed(4)}`);
    }
  }
  console.log('  活动声段:');
  for (const s of detectActivitySegments(wav)) {
    console.log(`    ${s.startSec.toFixed(2)}-${s.endSec.toFixed(2)}s rms=${s.maxRms.toFixed(3)}`);
  }
}
