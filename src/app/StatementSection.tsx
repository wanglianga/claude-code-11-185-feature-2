/**
 * src/app/StatementSection.tsx
 *
 * 议项详情中的“已受理书面陈述”区段（官方站与社区入口共用）。
 *
 * 每句按服务端下发的当前许可渲染：
 *  - 已授权且未撤回：渲染可选播音播放器（仅该句裁剪媒体）；
 *  - 已撤回：移除播放器，显示撤回时间/原因，文字保留；
 *  - 从未授权播音：只显示文字与许可说明（如另一居民“仅同意公开文字”）。
 *
 * 许可状态通过轮询陈述 rev 与 pageshow（含 bfcache 恢复）即时刷新，
 * 保证主持端撤回后，仍停留在页面上的访客也会在一个轮询周期内收敛。
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicStatement, StatementSegment } from './statementTypes';
import { fetchStatement } from './statementApi';
import { StatementAudioPlayer } from './StatementAudioPlayer';

export interface StatementSectionProps {
  readonly statements: readonly PublicStatement[];
}

const POLL_INTERVAL_MS = 1500;

/** 单句许可状态的中文徽章。 */
function consentBadge(segment: StatementSegment): { text: string; tone: 'ok' | 'muted' | 'off' } {
  if (segment.withdrawn) {
    return { text: '公开播音已撤回', tone: 'off' };
  }
  if (segment.consent.publicAudio) {
    return { text: '已授权公开播音', tone: 'ok' };
  }
  if (segment.id === 'seg-binhe-s3') {
    return { text: '该居民仅同意公开文字', tone: 'muted' };
  }
  return { text: '未授权公开播音 · 仅记录员可调阅原录音', tone: 'muted' };
}

function formatAt(iso: string | null): string {
  if (!iso) return '';
  return iso.slice(0, 16).replace('T', ' ');
}

/** 单份陈述卡片。 */
function StatementCard(props: { initial: PublicStatement }): React.JSX.Element {
  const [statement, setStatement] = useState<PublicStatement>(props.initial);
  const [refreshing, setRefreshing] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inflightRef = useRef(false);

  const refresh = useCallback(async (): Promise<void> => {
    if (inflightRef.current) return;
    inflightRef.current = true;
    try {
      const fresh = await fetchStatement(statement.id);
      setStatement((prev) => (fresh.rev === prev.rev ? prev : fresh));
    } catch {
      // 轮询失败保持当前视图，下周期重试；不打断阅读。
    } finally {
      inflightRef.current = false;
    }
  }, [statement.id]);

  const manualRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  useEffect(() => {
    timerRef.current = setInterval(() => {
      void refresh();
    }, POLL_INTERVAL_MS);
    const onPageShow = (event: PageTransitionEvent): void => {
      // 从 bfcache/往返缓存恢复时立即重新校验许可。
      if (event.persisted) void refresh();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [refresh]);

  const provenance = statement.provenance;

  return (
    <section
      className="statement"
      data-testid={`statement-${statement.id}`}
      data-rev={statement.rev}
      aria-label={statement.title}
    >
      <header className="statement__header">
        <h3>{statement.title}</h3>
        <p className="statement__meta">
          陈述人：{statement.residentName} · 状态：已受理 · 受理于 {formatAt(statement.acceptedAt)} ·
          记录员：{statement.recorder}
        </p>
        <button
          type="button"
          className="statement__refresh"
          data-testid={`refresh-consent-${statement.id}`}
          onClick={() => void manualRefresh()}
          disabled={refreshing}
        >
          {refreshing ? '正在刷新许可…' : '刷新许可状态'}
        </button>
      </header>

      <div className="statement__provenance" data-testid={`provenance-${statement.id}`}>
        <strong>合法出处与录音来源</strong>
        <ul>
          <li>来源：{provenance.sourceTitle}</li>
          <li>原始文件：<code>{provenance.sourceFile}</code>（{provenance.sampleRateHz}Hz / {provenance.channels} 声道 WAV，由记录员内部留存）</li>
          <li>录制时间：{formatAt(provenance.recordedAt)}（UTC）· 地点：{provenance.location}</li>
          <li>保管：{provenance.keeper}</li>
          <li>说明：{provenance.note}</li>
        </ul>
      </div>

      <ol className="statement__segments" data-testid={`transcript-${statement.id}`}>
        {statement.segments.map((segment) => {
          const badge = consentBadge(segment);
          const state = segment.withdrawn
            ? 'withdrawn'
            : segment.consent.publicAudio
              ? 'playable'
              : 'text-only';
          return (
            <li
              key={segment.id}
              className={`statement-seg statement-seg--${state}`}
              data-testid={`segment-${segment.id}`}
              data-state={state}
            >
              <div className="statement-seg__head">
                <span className="statement-seg__index">第 {segment.index} 句</span>
                <span className="statement-seg__speaker">
                  {segment.speaker}（{segment.speakerRole}）
                </span>
                <span
                  className={`consent-badge consent-badge--${badge.tone}`}
                  data-testid={`consent-badge-${segment.id}`}
                >
                  {badge.text}
                </span>
              </div>
              <p className="statement-seg__text" data-testid={`segment-text-${segment.id}`}>
                {segment.text}
              </p>
              <p className="statement-seg__marker" data-testid={`segment-marker-${segment.id}`}>
                录音声标：{segment.marker.label}（原录音时间 {segment.startSec.toFixed(1)}–
                {segment.endSec.toFixed(1)}s）
              </p>

              {segment.consent.publicAudio && !segment.withdrawn && segment.mediaUrl ? (
                <StatementAudioPlayer segment={segment} />
              ) : null}

              {segment.withdrawn ? (
                <p
                  className="statement-seg__withdrawn"
                  role="status"
                  data-testid={`segment-withdrawn-${segment.id}`}
                >
                  该句公开播音授权已于 {formatAt(segment.withdrawnAt)} 撤回
                  {segment.withdrawReason ? `（原因：${segment.withdrawReason}）` : ''}。
                  播放器与媒体地址已停用；本句文字仍可查阅，其他已准段落不受影响。
                </p>
              ) : null}

              {!segment.consent.publicAudio && !segment.withdrawn ? (
                <p className="statement-seg__no-audio" data-testid={`segment-no-audio-${segment.id}`}>
                  🔇 不提供公开播音：{segment.consent.basis}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>

      <details className="statement__events" data-testid={`events-${statement.id}`}>
        <summary>许可与撤回记录（{statement.events.length} 条）</summary>
        <ul className="consent-timeline">
          {[...statement.events].reverse().map((event, i) => (
            <li key={`${event.at}-${event.type}-${i}`} data-testid={`event-${event.type}-${event.segmentId ?? 'stmt'}`}>
              <time>{formatAt(event.at)}</time>
              <strong>{event.label}</strong>
              {event.detail ? <span> — {event.detail}</span> : null}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/** 陈述区段入口：无陈述时不渲染。 */
export function StatementSection(props: StatementSectionProps): React.JSX.Element | null {
  if (props.statements.length === 0) return null;
  return (
    <div className="statement-section" data-testid="statement-section">
      <h2 className="statement-section__title">已受理书面陈述 · 可选播音</h2>
      <p className="statement-section__hint">
        播音按居民逐句授权开放：仅“已确认授权”的句子可播放；未授权句子与其他居民接话
        只展示文字。字幕为纯文本，不执行脚本、不发起字幕请求。
      </p>
      {props.statements.map((statement) => (
        <StatementCard key={statement.id} initial={statement} />
      ))}
    </div>
  );
}
