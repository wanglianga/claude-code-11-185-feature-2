/**
 * shared/agenda/AgendaList.tsx
 *
 * 议项列表（共用开放组件，源码获准公开）。
 * 列表中的日期使用安全格式化，单个议项的异常日期
 * 不会拖垮整页，只会在该议项位置显示“日期待定”。
 */

import React from 'react';
import type { AgendaItem } from './types';
import { formatHearingDateSafe } from '../date/format';

export interface AgendaListProps {
  readonly items: readonly AgendaItem[];
  readonly locale: string;
  /** 点击某个议项时回调（由入口页面决定跳转方式）。 */
  readonly onOpen: (id: string) => void;
}

/** 议项列表。 */
export function AgendaList(props: AgendaListProps): React.JSX.Element {
  return (
    <ul className="agenda-list" data-testid="agenda-list">
      {props.items.map((item) => (
        <li key={item.id} className="agenda-list__row">
          <button
            type="button"
            className="agenda-list__open"
            data-testid={`open-${item.id}`}
            onClick={() => props.onOpen(item.id)}
          >
            <span className="agenda-list__title">{item.title}</span>
            <span className="agenda-list__date">
              {formatHearingDateSafe(item.hearingDate, props.locale)}
            </span>
            <span className="agenda-list__replies">
              获准答复 {item.approvedReplies.length} 条
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
