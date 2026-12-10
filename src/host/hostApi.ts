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

// ---------------------------------------------------------------------------
// 已受理书面陈述、原录音调阅与逐句撤回（记录员）
// ---------------------------------------------------------------------------

export interface HostMarker {
  readonly id: string;
  readonly frequencyHz: number;
  readonly label: string;
}

export interface HostSegment {
  readonly id: string;
  readonly index: number;
  readonly speaker: string;
  readonly speakerRole: string;
  readonly text: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly marker: HostMarker;
  readonly consent: {
    readonly publicText: boolean;
    readonly publicAudio: boolean;
    readonly recorderOriginalAccess: boolean;
    readonly basis: string;
  };
  readonly caption: { start: number; end: number; text: string } | null;
  readonly withdrawn: boolean;
  readonly withdrawnAt: string | null;
  readonly withdrawReason: string | null;
  readonly withdrawnBy: string | null;
}

export interface HostConsentEvent {
  readonly type: string;
  readonly at: string;
  readonly segmentId: string | null;
  readonly label: string;
  readonly detail: string;
}

export interface HostStatement {
  readonly id: string;
  readonly agendaId: string;
  readonly title: string;
  readonly residentName: string;
  readonly status: string;
  readonly submittedAt: string;
  readonly acceptedAt: string;
  readonly recorder: string;
  readonly originalFile: string;
  readonly rev: number;
  readonly provenance: {
    readonly sourceTitle: string;
    readonly sourceFile: string;
    readonly recordedAt: string;
    readonly location: string;
    readonly keeper: string;
    readonly note: string;
    readonly sampleRateHz: number;
  };
  readonly segments: HostSegment[];
  readonly events: HostConsentEvent[];
}

/** 获取全部书面陈述（内部完整视图，含未授权段落与原录音文件名）。 */
export function hostListStatements(): Promise<HostStatement[]> {
  return req<HostStatement[]>('/api/host/statements');
}

/** 原录音媒体地址：<audio> 无法带 Authorization 头，使用一次性会话令牌查询参数。 */
export function hostOriginalMediaUrl(statementId: string): string {
  const qs = token ? `?token=${encodeURIComponent(token)}` : '';
  return `/api/host/statements/${encodeURIComponent(statementId)}/original-media${qs}`;
}

/** 记录员撤回单个声段的公开播音授权。 */
export function hostWithdrawSegment(
  statementId: string,
  segmentId: string,
  reason: string,
  operator = 'host',
): Promise<{ ok: boolean; changed: boolean; rev: number; withdrawnAt: string }> {
  return req(`/api/host/statements/${encodeURIComponent(statementId)}/segments/${encodeURIComponent(segmentId)}/withdraw`, {
    method: 'POST',
    body: JSON.stringify({ reason, operator }),
  });
}
