/**
 * src/app/api.ts
 *
 * 公开 API 客户端：议项查询与意见提交。
 */

import type { AgendaItem, OpinionDraft } from '../../shared/agenda/types';
import type { AgendaDetail } from './statementTypes';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'content-type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    throw new Error(`请求失败: ${res.status}`);
  }
  return (await res.json()) as T;
}

/** 获取议项列表。 */
export function fetchAgenda(): Promise<AgendaItem[]> {
  return request<AgendaItem[]>('/api/agenda');
}

/** 获取单个议项详情（含已受理书面陈述与逐句许可范围）。 */
export function fetchAgendaItem(id: string): Promise<AgendaDetail> {
  return request<AgendaDetail>(`/api/agenda/${encodeURIComponent(id)}`);
}

/** 提交意见（申请）。 */
export function submitOpinion(draft: OpinionDraft): Promise<{ id: string }> {
  return request<{ id: string }>(`/api/agenda/${encodeURIComponent(draft.agendaId)}/opinions`, {
    method: 'POST',
    body: JSON.stringify(draft),
  });
}
