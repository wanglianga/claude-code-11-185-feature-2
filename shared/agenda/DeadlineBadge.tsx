/**
 * shared/agenda/DeadlineBadge.tsx
 *
 * 截止日徽章（共用开放组件，源码获准公开）。
 *
 * 详情页与议项卡片都会使用本组件展示听证日与意见截止日。
 * 本组件不捕获日期解析异常：当议项的听证日期非法时，
 * HearingDateError 会穿过本组件继续上抛，由页面的错误边界接管。
 */

import React from 'react';
import { formatDeadlineBadge } from '../date/format';

export interface DeadlineBadgeProps {
  /** 议项的听证日期原始字符串。 */
  readonly hearingDate: string;
  /** 展示语言。 */
  readonly locale: string;
}

/**
 * 截止日徽章。渲染链路为：
 * DeadlineBadge -> formatDeadlineBadge -> describeHearingSchedule
 * -> parseHearingDate，是公开异常传播路径上的共用组件之一。
 */
export function DeadlineBadge(props: DeadlineBadgeProps): React.JSX.Element {
  const text = formatDeadlineBadge(props.hearingDate, props.locale);
  return (
    <div className="deadline-badge" data-testid="deadline-badge">
      <p className="deadline-badge__hearing">{text.hearingText}</p>
      <p className="deadline-badge__opinion">{text.opinionDeadlineText}</p>
      <p className="deadline-badge__reply">{text.replyDeadlineText}</p>
      {text.makeupText ? (
        <p className="deadline-badge__makeup">{text.makeupText}</p>
      ) : null}
    </div>
  );
}
