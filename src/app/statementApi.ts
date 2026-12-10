/**
 * src/app/statementApi.ts
 *
 * 书面陈述公开 API 客户端：列表、单份轮询。
 * 所有响应均为 no-store；媒体地址由服务端按当前许可下发。
 */

import type { PublicStatement } from './statementTypes';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`请求失败: ${res.status}`);
  return (await res.json()) as T;
}

/** 全部书面陈述（历史页）。 */
export function fetchStatements(): Promise<PublicStatement[]> {
  return getJson<PublicStatement[]>('/api/statements');
}

/** 单份陈述（详情页轮询许可修订）。 */
export function fetchStatement(id: string): Promise<PublicStatement> {
  return getJson<PublicStatement>(`/api/public/statements/${encodeURIComponent(id)}`);
}
