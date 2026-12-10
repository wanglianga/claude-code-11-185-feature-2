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
  hostAccept,
  hostListOpinions,
  hostLogin,
  hostPublish,
  hostPublishStatus,
  hostReply,
} from './hostApi';
import { reviewReplyBody } from '../private/review/reviewEngine';
import { ErrorBoundary } from '../app/ErrorBoundary';
import { reportClientError } from '../app/diagnostics';

/** 主持端应用。 */
export function HostApp(): React.JSX.Element {
  const [loggedIn, setLoggedIn] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [opinions, setOpinions] = useState<HostOpinion[]>([]);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [makeupDate, setMakeupDate] = useState('');
  const [publishNote, setPublishNote] = useState('');
  const [publishing, setPublishing] = useState(false);

  async function reload(): Promise<void> {
    setOpinions(await hostListOpinions());
  }

  async function doLogin(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setLoginError(null);
    try {
      await hostLogin(username, password);
      setLoggedIn(true);
      await reload();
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
