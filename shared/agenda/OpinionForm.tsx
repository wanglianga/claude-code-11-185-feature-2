/**
 * shared/agenda/OpinionForm.tsx
 *
 * 意见提交表单（共用开放组件，源码获准公开）。
 * 居民在两个公开入口提交意见时使用完全相同的表单组件。
 */

import React, { useState } from 'react';
import { validateOpinionBody, validateNickname } from '../text/validate';

export interface OpinionFormProps {
  /** 提交回调，返回是否成功。 */
  readonly onSubmit: (draft: { nickname: string; contact: string; body: string }) => Promise<boolean>;
}

/** 意见提交表单。 */
export function OpinionForm(props: OpinionFormProps): React.JSX.Element {
  const [nickname, setNickname] = useState('');
  const [contact, setContact] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    const nickCheck = validateNickname(nickname);
    if (nickCheck) { setError(nickCheck); return; }
    const bodyCheck = validateOpinionBody(body);
    if (bodyCheck) { setError(bodyCheck); return; }
    setBusy(true);
    try {
      const ok = await props.onSubmit({ nickname: nickname.trim(), contact: contact.trim(), body: body.trim() });
      if (ok) {
        setDone(true);
      } else {
        setError('提交失败，请稍后重试。');
      }
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="opinion-form__done" data-testid="opinion-submitted">
        意见已提交，主持人受理并答复后，获准答复将在本页公示。
      </p>
    );
  }

  return (
    <form className="opinion-form" data-testid="opinion-form" onSubmit={handleSubmit}>
      <label>
        称呼
        <input
          name="nickname"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="怎么称呼您"
        />
      </label>
      <label>
        联系方式（可选）
        <input
          name="contact"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="电话或邮箱，便于必要时核实"
        />
      </label>
      <label>
        意见内容
        <textarea
          name="body"
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="请写下您对本议项的意见或申请"
        />
      </label>
      {error ? <p className="opinion-form__error" role="alert">{error}</p> : null}
      <button type="submit" disabled={busy} data-testid="opinion-submit">
        {busy ? '提交中…' : '提交意见'}
      </button>
    </form>
  );
}
