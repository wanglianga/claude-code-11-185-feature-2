/**
 * src/app/StatementAudioPlayer.tsx
 *
 * 已授权单句的可选播音播放器（居民端与历史页共用）。
 *
 * 安全与边界：
 *  - 媒体地址由服务端按当前许可下发，只指向该句的独立裁剪 WAV；
 *    组件不接触、也无法构造原录音或其他声段地址；
 *  - 字幕只经 toPlainCaption 清洗后作为 React 文本渲染，
 *    不使用 HTML 注入、<track> 或任何字幕网络请求；
 *  - 点击播放后记录到 `data-start-latency-ms`（点击 → playing），
 *    供独立 Chromium 实测核对“900ms 内开始”。
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { StatementSegment } from './statementTypes';
import { toPlainCaption } from './captionSafety';

export interface StatementAudioPlayerProps {
  readonly segment: StatementSegment;
  /** 可选：播放/状态变化回调（用于父级统计等）。 */
  readonly onPlayingChange?: (playing: boolean) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

/** 单句裁剪播放器。 */
export function StatementAudioPlayer(props: StatementAudioPlayerProps): React.JSX.Element {
  const { segment } = props;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clickAtRef = useRef<number>(0);
  const measurePendingRef = useRef<boolean>(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(segment.endSec - segment.startSec);
  const [startLatencyMs, setStartLatencyMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 段落地址变化（理论上仅在撤回导致卸载前发生）时复位。
  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setError(null);
    setStartLatencyMs(null);
  }, [segment.mediaUrl]);

  // 卸载时暂停，避免离开页面后仍发声。
  useEffect(() => () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
  }, []);

  const handlePlayClick = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !segment.mediaUrl) return;
    setError(null);
    if (audio.paused) {
      clickAtRef.current = performance.now();
      measurePendingRef.current = true;
      audio.play().catch((err: unknown) => {
        measurePendingRef.current = false;
        setPlaying(false);
        setError(`播音无法开始：${err instanceof Error ? err.message : String(err)}`);
      });
    } else {
      audio.pause();
    }
  }, [segment.mediaUrl]);

  const handlePlaying = useCallback(() => {
    setPlaying(true);
    props.onPlayingChange?.(true);
    if (measurePendingRef.current) {
      measurePendingRef.current = false;
      setStartLatencyMs(Math.round(performance.now() - clickAtRef.current));
    }
  }, [props]);

  const handlePause = useCallback(() => {
    setPlaying(false);
    props.onPlayingChange?.(false);
  }, [props]);

  const handleTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (audio) setCurrent(audio.currentTime);
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
    }
  }, []);

  const handleEnded = useCallback(() => {
    setPlaying(false);
    setCurrent(duration);
    props.onPlayingChange?.(false);
  }, [duration, props]);

  const handleSeek = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    const value = Number(event.target.value);
    setCurrent(value);
    if (audio && Number.isFinite(value)) audio.currentTime = value;
  }, []);

  const handleError = useCallback(() => {
    measurePendingRef.current = false;
    setPlaying(false);
    setError('媒体加载失败：该句播音可能已被撤回或网络不可用，请刷新许可状态。');
  }, []);

  const captionText = toPlainCaption(segment.caption?.text ?? segment.text);
  const cueActive = segment.caption
    ? current >= segment.caption.start && current <= segment.caption.end
    : true;

  return (
    <div
      className="audio-player"
      data-testid={`player-${segment.id}`}
      data-segment-id={segment.id}
      data-start-latency-ms={startLatencyMs ?? ''}
    >
      <div className="audio-player__row">
        <button
          type="button"
          className="audio-player__toggle"
          data-testid={`play-${segment.id}`}
          onClick={handlePlayClick}
          aria-pressed={playing}
        >
          {playing ? '⏸ 暂停本句' : startLatencyMs != null ? '▶ 重新播放本句' : '▶ 播放本句播音（已授权）'}
        </button>
        <span className="audio-player__marker" data-testid={`marker-${segment.id}`}>
          {segment.marker.label}
        </span>
      </div>
      <audio
        ref={audioRef}
        data-testid={`audio-${segment.id}`}
        src={segment.mediaUrl ?? undefined}
        preload="auto"
        playsInline
        onPlaying={handlePlaying}
        onPause={handlePause}
        onEnded={handleEnded}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onError={handleError}
      />
      <div className="audio-player__seek-row">
        <input
          type="range"
          className="audio-player__seek"
          data-testid={`seek-${segment.id}`}
          min={0}
          max={Number.isFinite(duration) ? duration : segment.endSec - segment.startSec}
          step={0.01}
          value={Math.min(current, duration || segment.endSec - segment.startSec)}
          onChange={handleSeek}
          aria-label={`第 ${segment.index} 句播放进度（可拖动）`}
        />
        <span className="audio-player__time" data-testid={`time-${segment.id}`}>
          {formatTime(current)} / {formatTime(duration)}
        </span>
      </div>
      <div
        className={`audio-player__caption${cueActive ? ' is-active' : ''}`}
        data-testid={`caption-${segment.id}`}
        data-cue-active={cueActive ? 'true' : 'false'}
        aria-live="polite"
      >
        <span className="audio-player__caption-tag">字幕（纯文本）</span>
        <p className="audio-player__caption-text">{captionText}</p>
      </div>
      {error ? (
        <p className="audio-player__error" role="alert" data-testid={`audio-error-${segment.id}`}>
          {error}
        </p>
      ) : null}
      <p className="audio-player__scope" data-testid={`scope-${segment.id}`}>
        公开播放范围仅限第 {segment.index} 句裁剪录音（独立文件，可拖动进度）；
        其他句子与原录音不对公众开放。授权依据：{segment.consent.basis}
      </p>
    </div>
  );
}
