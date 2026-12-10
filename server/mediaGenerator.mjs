/**
 * server/mediaGenerator.mjs
 *
 * 确定性合成本题所需的录音样本（无外部音频依赖、无随机数）：
 *   - 完整“现场录音”：按 statementFixture 的时间轴排列各声段，
 *     每个声段开头是一串可辨声标（特定频率的三短音），
 *     其后是低频、带音节式幅度起伏的“话音质感”纹理；
 *   - 公开裁剪片段：从完整录音 PCM 中按 [startSec, endSec) 精确切出，
 *     因此公开媒体在字节层面只包含获授权那一句，Range 拖动也只能
 *     在该裁剪文件内移动，无法借偏移读到其他声段。
 *
 * 输出 16-bit 单声道 PCM WAV（默认 22050 Hz），Chromium 可直接播放，
 * 核对脚本可用 Goertzel 在实际播放录音中识别声标频率。
 */

import { AUDIO_SAMPLE_RATE } from './statementFixture.mjs';

/** 把 Float32 采样编码为 16-bit PCM WAV Buffer。 */
export function encodeWav(samples, sampleRate = AUDIO_SAMPLE_RATE) {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM fmt chunk 长度
  buf.writeUInt16LE(1, 20); // 音频格式：PCM
  buf.writeUInt16LE(1, 22); // 单声道
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // 字节率
  buf.writeUInt16LE(2, 32); // 块对齐
  buf.writeUInt16LE(16, 34); // 位深
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

/** 生成一个带起止淡入淡出的正弦音。 */
function addTone(track, startSec, durSec, freq, amp, sampleRate, phase = 0) {
  const start = Math.round(startSec * sampleRate);
  const n = Math.round(durSec * sampleRate);
  const fade = Math.min(Math.round(0.012 * sampleRate), Math.floor(n / 4));
  for (let i = 0; i < n; i += 1) {
    const idx = start + i;
    if (idx < 0 || idx >= track.length) continue;
    let env = 1;
    if (i < fade) env = i / fade;
    else if (i > n - fade) env = (n - i) / fade;
    track[idx] += amp * env * Math.sin(2 * Math.PI * freq * (i / sampleRate) + phase);
  }
}

/**
 * 生成单个声段的采样（相对该段起点的时间轴）。
 * 结构：0.15s 起三声短促标音（频率 marker.frequencyHz，节奏 0.16s 响 / 0.09s 停），
 * 0.88s 起为低频话音质感纹理（全部能量在 200Hz 以下，不污染声标频带）。
 */
function renderSegment(segment, sampleRate) {
  const duration = segment.endSec - segment.startSec;
  const track = new Float32Array(Math.round(duration * sampleRate));

  // 三个可辨声标短音。
  const beepDur = 0.16;
  const period = 0.25;
  for (let k = 0; k < 3; k += 1) {
    addTone(track, 0.15 + k * period, beepDur, segment.marker.frequencyHz, 0.5, sampleRate, k * 0.7);
  }

  // 话音质感：三个低频载波 + 缓慢音节幅度包络（确定性，不模拟可懂语音）。
  const bodyStart = 0.9;
  const bodyEnd = duration - 0.12;
  const bodyLen = Math.max(0, bodyEnd - bodyStart);
  const syllables = 4;
  const f0 = 96 + (segment.index % 3) * 7; // 不同陈述人略有音高差异
  for (let t = bodyStart; t < bodyEnd; t += 1 / sampleRate) {
    const rel = t - bodyStart;
    // 音节包络：4 个平缓起伏。
    const syllPhase = (rel / bodyLen) * syllables * Math.PI * 2;
    const syllEnv = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(syllPhase - Math.PI / 2));
    const vibrato = 1 + 0.012 * Math.sin(2 * Math.PI * 4.5 * rel);
    let v = 0;
    v += 0.55 * Math.sin(2 * Math.PI * f0 * vibrato * rel);
    v += 0.30 * Math.sin(2 * Math.PI * f0 * 1.5 * vibrato * rel + 1.1);
    v += 0.18 * Math.sin(2 * Math.PI * f0 * 2.02 * vibrato * rel + 2.3);
    // 极轻的确定性“气声”纹理。
    const noise = Math.sin(rel * 12989.17) * Math.sin(rel * 4096.31);
    track[Math.round(t * sampleRate)] += 0.16 * syllEnv * v + 0.012 * noise * syllEnv;
  }

  // 整体限幅，避免叠加削波。
  for (let i = 0; i < track.length; i += 1) {
    track[i] = Math.tanh(track[i] * 1.1) * 0.92;
  }
  return track;
}

/** 按规范样本渲染完整原始录音（含段间 0.3s 静音间隙）。 */
export function renderOriginalWav(statement, sampleRate = AUDIO_SAMPLE_RATE) {
  const lastEnd = Math.max(...statement.segments.map((s) => s.endSec));
  const totalSec = lastEnd + 0.25;
  const full = new Float32Array(Math.round(totalSec * sampleRate));
  for (const segment of statement.segments) {
    const part = renderSegment(segment, sampleRate);
    const offset = Math.round(segment.startSec * sampleRate);
    full.set(part, offset);
  }
  return encodeWav(full, sampleRate);
}

/** 从完整录音 WAV Buffer 中按秒切出单段裁剪 WAV（精确采样对齐）。 */
export function sliceWav(originalWavBuffer, startSec, endSec, sampleRate = AUDIO_SAMPLE_RATE) {
  // 本生成器写出的 WAV 固定为 44 字节头、单声道 16-bit。
  const dataOffset = 44;
  const totalSamples = (originalWavBuffer.length - dataOffset) / 2;
  const startSample = Math.max(0, Math.round(startSec * sampleRate));
  const endSample = Math.min(totalSamples, Math.round(endSec * sampleRate));
  const sliced = new Float32Array(endSample - startSample);
  for (let i = 0; i < sliced.length; i += 1) {
    sliced[i] = originalWavBuffer.readInt16LE(dataOffset + (startSample + i) * 2) / 32768;
  }
  return encodeWav(sliced, sampleRate);
}

/**
 * 生成一份陈述的全部媒体：原始录音 + 每段裁剪片段。
 * 返回 { original: Buffer, clips: Map<segmentId, Buffer> }。
 */
export function buildStatementMedia(statement) {
  const original = renderOriginalWav(statement);
  const clips = new Map();
  for (const segment of statement.segments) {
    clips.set(segment.id, sliceWav(original, segment.startSec, segment.endSec));
  }
  return { original, clips };
}
