/**
 * shared/agenda/AgendaItemCard.tsx
 *
 * 议项卡片（共用开放组件，源码获准公开）。
 *
 * 官方站与合作社区自托管页的议项详情都渲染本组件，
 * 保证同一议项在两个入口中展示完全一致的内容。
 */

import React from 'react';
import type { AgendaItem } from './types';
import { DeadlineBadge } from './DeadlineBadge';
import { ApprovedReplyView } from './ApprovedReplyView';

export interface AgendaItemCardProps {
  readonly item: AgendaItem;
  readonly locale: string;
}

/**
 * 议项卡片。卡片内的 DeadlineBadge 是公开异常传播链路上的
 * 第二个共用组件：日期解析异常会从 DeadlineBadge 穿过本组件
 * 继续上抛到页面错误边界。
 */
export function AgendaItemCard(props: AgendaItemCardProps): React.JSX.Element {
  const { item, locale } = props;
  return (
    <article className="agenda-card" data-testid="agenda-card" data-agenda-id={item.id}>
      <header className="agenda-card__header">
        <h2>{item.title}</h2>
        <p className="agenda-card__organizer">主办单位：{item.organizer}</p>
      </header>
      <p className="agenda-card__summary">{item.summary}</p>
      <p className="agenda-card__venue">听证地点：{item.venue}</p>
      <DeadlineBadge hearingDate={item.hearingDate} locale={locale} />
      <section className="agenda-card__replies">
        <h3>获准答复</h3>
        {item.approvedReplies.length === 0 ? (
          <p className="agenda-card__no-reply">暂无获准公开的答复。</p>
        ) : (
          item.approvedReplies.map((reply) => (
            <ApprovedReplyView key={reply.id} reply={reply} locale={locale} />
          ))
        )}
      </section>
    </article>
  );
}
