/**
 * shared/agenda/ApprovedReplyView.tsx
 *
 * 获准答复视图（共用开放组件，源码获准公开）。
 * 只有状态为“已答复并获准公开”的答复才会进入本组件。
 */

import React from 'react';
import type { ApprovedReply } from './types';

export interface ApprovedReplyViewProps {
  readonly reply: ApprovedReply;
  readonly locale: string;
}

/** 单条获准答复的展示。 */
export function ApprovedReplyView(props: ApprovedReplyViewProps): React.JSX.Element {
  const { reply } = props;
  const published = reply.publishedAt.slice(0, 10);
  return (
    <blockquote className="approved-reply" data-testid="approved-reply">
      <p className="approved-reply__body">{reply.body}</p>
      <footer className="approved-reply__meta">
        主持人答复 · 公示于 {published}
      </footer>
    </blockquote>
  );
}
