/**
 * src/host/hostApi.ts
 *
 * 主持端 API 客户端（内部站使用）。
 */

export interface HostOpinion {
  readonly id: string;
  readonly agendaId: string;
  readonly nickname: string;
  readonly contact: string;
  readonly body: string;
  readonly status: 'received' | 'accepted' | 'replied';
  readonly submittedAt: string;
  readonly reply?: { body: string; publishedAt: string };
}

let token: string | null = null;

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `请求失败: ${res.status}`);
  }
  return data as T;
}

/** 主持人登录。 */
export async function hostLogin(username: string, password: string): Promise<void> {
  const data = await req<{ token: string }>('/api/host/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  token = data.token;
}

/** 获取全部意见。 */
export function hostListOpinions(): Promise<HostOpinion[]> {
  return req<HostOpinion[]>('/api/host/opinions');
}

/** 受理一条意见。 */
export function hostAccept(id: string): Promise<void> {
  return req<void>(`/api/host/opinions/${encodeURIComponent(id)}/accept`, { method: 'POST' });
}

/** 答复一条意见（服务端会再次进行内部审核）。 */
export function hostReply(id: string, body: string): Promise<void> {
  return req<void>(`/api/host/opinions/${encodeURIComponent(id)}/reply`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

/** 发起改发（重新发布）。返回发行批次。 */
export function hostPublish(makeupDate: string, note: string): Promise<{ issue: string }> {
  return req<{ issue: string }>('/api/host/publish', {
    method: 'POST',
    body: JSON.stringify({ makeupDate, note }),
  });
}

/** 查询改发进度。 */
export function hostPublishStatus(): Promise<{ running: boolean; lastIssue: string | null; log: string }> {
  return req('/api/host/publish-status');
}
