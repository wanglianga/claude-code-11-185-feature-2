/**
 * shared/agenda/StatusTimeline.tsx
 *
 * 意见办理进度条（共用开放组件，源码获准公开）。
 * 居民提交意见后，可以在议项页看到自己意见的办理进度。
 */

import React from 'react';
import type { OpinionStatus } from './types';

const STEPS: readonly { key: OpinionStatus; label: string }[] = [
  { key: 'received', label: '已收到' },
  { key: 'accepted', label: '已受理' },
  { key: 'replied', label: '已答复' },
];

export interface StatusTimelineProps {
  readonly status: OpinionStatus;
}

/** 三步办理进度展示。 */
export function StatusTimeline(props: StatusTimelineProps): React.JSX.Element {
  const current = STEPS.findIndex((s) => s.key === props.status);
  return (
    <ol className="status-timeline" data-testid="status-timeline">
      {STEPS.map((step, index) => (
        <li
          key={step.key}
          className={index <= current ? 'status-timeline__step is-done' : 'status-timeline__step'}
        >
          {step.label}
        </li>
      ))}
    </ol>
  );
}
