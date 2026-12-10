/**
 * src/host/HostApp.tsx
 *
 * 主持端应用（内部站）。主持人在这里受理意见、作出答复并改发。
 * 答复文本在提交前先经过内部审核引擎（src/private/review），
 * 审核不通过会抛出内部异常并由错误边界记录。
 */

import React, { useEffect, useState } from 'react';
import {
  HostOpinion,
  HostStatement,
  hostAccept,
  hostListOpinions,
  hostListStatements,
  hostLogin,
  hostOriginalMediaUrl,
  hostPublish,
  hostPublishStatus,
  hostReply,
  hostWithdrawSegment,
} from './hostApi';
import { reviewReplyBody } from '../private/review/reviewEngine';
import { ErrorBoundary } from '../app/ErrorBoundary';
import { reportClientError } from '../app/diagnostics';

function formatHostTime(iso: string | null): string {
  if (!iso) return '';
  return iso.slice(0, 16).replace('T', ' ');
}

/**
 * 记录员书面陈述管理区：
 *  - 调阅完整获准原录音（含三个声标，令牌经查询参数传给 <audio>）；
 *  - 查看每句的同意范围与声标；
 *  - 对已授权公开播音的句子执行单句撤回（不影响其他段落）。
 */
function HostStatementSection(props: {
  readonly statements: readonly HostStatement[];
  readonly operator: string;
  readonly onChanged: () => Promise<void>;
  readonly onNotice: (msg: string) => void;
}): React.JSX.Element {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function doWithdraw(statementId: string, segmentId: string): Promise<void> {
    setBusyId(segmentId);
    try {
      const res = await hostWithdrawSegment(
        statementId,
        segmentId,
        reasons[segmentId] ?? '',
        props.operator || 'host',
      );
      props.onNotice(
        `已撤回 ${segmentId} 的公开播音授权（许可修订 rev=${res.rev}）；公开端将在一个轮询周期内停止提供该句，其他已准段落不受影响。`,
      );
      await props.onChanged();
    } catch (err) {
      props.onNotice(`撤回失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="host-statements" data-testid="statements-section">
      <h2>书面陈述 · 录音调阅与逐句许可（记录员）</h2>
      <p className="host__hint">
        原录音为完整现场录音（含全部声段），仅记录员凭主持端令牌可调阅；公开端只提供居民逐句授权的裁剪句。
      </p>
      {props.statements.length === 0 ? <p>暂无已受理书面陈述。</p> : null}
      {props.statements.map((stmt) => (
        <article key={stmt.id} className="host-statement" data-testid={`host-statement-${stmt.id}`} data-rev={stmt.rev}>
          <header>
            <strong>{stmt.title}</strong>
            <div className="host__meta">
              陈述人：{stmt.residentName} · 议项 <code>{stmt.agendaId}</code> · 修订 rev={stmt.rev} ·
              受理于 {formatHostTime(stmt.acceptedAt)} · 记录员 {stmt.recorder}
            </div>
          </header>

          <div className="host-recording" data-testid={`host-recording-${stmt.id}`}>
            <p>
              <strong>获准原录音（内部调阅）</strong>：<code>{stmt.originalFile}</code> ·{' '}
              {stmt.provenance.sampleRateHz}Hz · 录制 {formatHostTime(stmt.provenance.recordedAt)} ·{' '}
              {stmt.provenance.location}
            </p>
            <button
              type="button"
              data-testid={`host-original-play-${stmt.id}`}
              onClick={() => {
                const el = document.querySelector<HTMLAudioElement>(`[data-testid="host-original-audio-${stmt.id}"]`);
                void el?.play().catch(() => undefined);
              }}
            >
              ▶ 调阅播放完整原录音（含全部声标）
            </button>
            <audio
              controls
              preload="none"
              data-testid={`host-original-audio-${stmt.id}`}
              src={hostOriginalMediaUrl(stmt.id)}
            />
          </div>

          <ol className="host-seg-list">
            {stmt.segments.map((seg) => (
              <li key={seg.id} className="host-seg" data-testid={`segment-row-${seg.id}`} data-withdrawn={seg.withdrawn ? 'true' : 'false'}>
                <div className="host-seg__row">
                  <strong>第 {seg.index} 句 · {seg.speaker}</strong>
                  <span className="host-seg__marker">{seg.marker.label}</span>
                  {seg.withdrawn ? (
                    <span className="consent-badge consent-badge--off" data-testid={`host-withdrawn-badge-${seg.id}`}>
                      已撤回 {formatHostTime(seg.withdrawnAt)}
                    </span>
                  ) : seg.consent.publicAudio ? (
                    <span className="consent-badge consent-badge--ok">已授权公开播音</span>
                  ) : (
                    <span className="consent-badge consent-badge--muted">
                      {seg.id === 'seg-binhe-s3' ? '仅同意公开文字' : '未授权公开播音'}
                    </span>
                  )}
                </div>
                <p className="host-seg__text" data-testid={`host-seg-text-${seg.id}`}>{seg.text}</p>
                <p className="host-seg__basis">授权依据：{seg.consent.basis}</p>
                {seg.withdrawn ? (
                  <p className="host-withdrawn-note" data-testid={`host-withdrawn-note-${seg.id}`}>
                    撤回原因：{seg.withdrawReason ?? '—'}（操作人 {seg.withdrawnBy ?? 'host'}）
                  </p>
                ) : seg.consent.publicAudio ? (
                  <div className="host-withdraw-row">
                    <input
                      placeholder="撤回原因（可选，将记入许可历史）"
                      value={reasons[seg.id] ?? ''}
                      data-testid={`withdraw-reason-${seg.id}`}
                      onChange={(e) => setReasons((r) => ({ ...r, [seg.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="host-withdraw-btn"
                      data-testid={`withdraw-${seg.id}`}
                      disabled={busyId === seg.id}
                      onClick={() => void doWithdraw(stmt.id, seg.id)}
                    >
                      {busyId === seg.id ? '撤回中…' : `撤回第 ${seg.index} 句公开播音`}
                    </button>
                  </div>
                ) : (
                  <p className="host-withdrawn-note">该句本就不向公众提供播音，无需撤回。</p>
                )}
              </li>
            ))}
          </ol>

          <details className="statement__events">
            <summary>许可/撤回时间线（{stmt.events.length} 条）</summary>
            <ul className="consent-timeline">
              {[...stmt.events].reverse().map((e, i) => (
                <li key={`${e.at}-${e.type}-${i}`}>
                  <time>{formatHostTime(e.at)}</time>
                  <strong>{e.label}</strong>
                  {e.detail ? <span> — {e.detail}</span> : null}
                </li>
              ))}
            </ul>
          </details>
        </article>
      ))}
    </section>
  );
}

/** 主持端应用。 */
export function HostApp(): React.JSX.Element {
  const [loggedIn, setLoggedIn] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [opinions, setOpinions] = useState<HostOpinion[]>([]);
  const [statements, setStatements] = useState<HostStatement[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [makeupDate, setMakeupDate] = useState('');
  const [publishNote, setPublishNote] = useState('');
  const [publishing, setPublishing] = useState(false);

  async function reload(): Promise<void> {
    setOpinions(await hostListOpinions());
  }

  async function reloadStatements(): Promise<void> {
    setStatements(await hostListStatements());
  }

  async function doLogin(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setLoginError(null);
    try {
      await hostLogin(username, password);
      setLoggedIn(true);
      await Promise.all([reload(), reloadStatements()]);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : String(err));
    }
  }

  async function doAccept(id: string): Promise<void> {
    await hostAccept(id);
    await reload();
  }

  /**
   * 提交答复。先运行内部审核引擎：审核不通过时抛出
   * ReviewViolationError，这里捕获后上报内部诊断并向主持人
   * 展示提示；审核通过的答复提交服务端进入公示流程。
   */
  async function doReply(id: string): Promise<void> {
    const body = (replyDrafts[id] ?? '').trim();
    try {
      reviewReplyBody(body, {
        operator: username,
        opinionId: id,
        at: new Date().toISOString(),
      });
    } catch (err) {
      reportClientError(err);
      setNotice(`答复未通过内部审核，已记录（${id}）。`);
      return;
    }
    await hostReply(id, body);
    setNotice(`已答复 ${id}，答复已获准公示。`);
    await reload();
  }

  async function doPublish(): Promise<void> {
    setPublishing(true);
    setNotice('改发进行中，正在重建两个公开入口…');
    try {
      const { issue } = await hostPublish(makeupDate, publishNote);
      for (;;) {
        const status = await hostPublishStatus();
        if (!status.running) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
      setNotice(`改发完成，新发行批次 ${issue} 已同步到两个公开入口。`);
    } finally {
      setPublishing(false);
    }
  }

  if (!loggedIn) {
    return (
      <div className="host">
        <h1>听证主持端（内部）</h1>
        <form onSubmit={doLogin} className="host__login" data-testid="host-login">
          <label>
            账号
            <input name="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label>
            密码
            <input
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {loginError ? <p role="alert">{loginError}</p> : null}
          <button type="submit" data-testid="host-login-submit">登录</button>
        </form>
      </div>
    );
  }

  return (
    <div className="host">
      <h1>听证主持端（内部）</h1>
      {notice ? <p className="host__notice" data-testid="host-notice">{notice}</p> : null}
      <ErrorBoundary>
        <section>
          <h2>意见办理队列</h2>
          {opinions.length === 0 ? <p>暂无意见。</p> : null}
          {opinions.map((op) => (
            <article key={op.id} className="host__opinion" data-testid={`opinion-${op.id}`}>
              <header>
                <strong>{op.nickname}</strong> 就 <code>{op.agendaId}</code> 提交于{' '}
                {op.submittedAt.slice(0, 16).replace('T', ' ')} · 状态：{op.status}
              </header>
              <p>{op.body}</p>
              {op.reply ? <p>已公示答复：{op.reply.body}</p> : null}
              <div className="host__actions">
                {op.status === 'received' ? (
                  <button
                    type="button"
                    data-testid={`accept-${op.id}`}
                    onClick={() => void doAccept(op.id)}
                  >
                    受理
                  </button>
                ) : null}
                {op.status === 'accepted' ? (
                  <>
                    <input
                      placeholder="答复内容（先经内部审核）"
                      value={replyDrafts[op.id] ?? ''}
                      data-testid={`reply-input-${op.id}`}
                      onChange={(e) =>
                        setReplyDrafts((d) => ({ ...d, [op.id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      data-testid={`reply-${op.id}`}
                      onClick={() => void doReply(op.id).catch(() => undefined)}
                    >
                      答复并公示
                    </button>
                  </>
                ) : null}
              </div>
            </article>
          ))}
        </section>
        <HostStatementSection
          statements={statements}
          operator={username || 'host'}
          onChanged={reloadStatements}
          onNotice={setNotice}
        />
        <section>
          <h2>改发（重新发布两个公开入口）</h2>
          <label>
            新获准补开听证日（YYYY-MM-DD，可空）
            <input
              value={makeupDate}
              data-testid="makeup-date"
              onChange={(e) => setMakeupDate(e.target.value)}
            />
          </label>
          <label>
            改发说明
            <input
              value={publishNote}
              data-testid="publish-note"
              onChange={(e) => setPublishNote(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={publishing}
            data-testid="publish-button"
            onClick={() => void doPublish()}
          >
            {publishing ? '改发中…' : '改发'}
          </button>
        </section>
      </ErrorBoundary>
    </div>
  );
}
