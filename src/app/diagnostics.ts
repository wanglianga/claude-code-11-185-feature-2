/**
 * src/app/diagnostics.ts
 *
 * 客户端诊断上报：把浏览器捕获的异常（含生成位置栈）发送到
 * 本入口的诊断端点。上报内容只包含入口标识、发行号与异常栈，
 * 不携带任何用户信息。
 */

declare const __ENTRY__: string;
declare const __RELEASE__: string;
declare const __ISSUE__: string;

export interface ClientErrorReport {
  readonly entry: string;
  readonly release: string;
  readonly issue: string;
  readonly message: string;
  readonly stack: string;
  readonly url: string;
  readonly at: string;
}

/** 上报一次客户端异常。失败静默，不影响页面。 */
export function reportClientError(error: unknown): void {
  const err = error instanceof Error ? error : new Error(String(error));
  const report: ClientErrorReport = {
    entry: __ENTRY__,
    release: __RELEASE__,
    issue: __ISSUE__,
    message: `${err.name}: ${err.message}`,
    stack: err.stack ?? '',
    url: window.location.href,
    at: new Date().toISOString(),
  };
  fetch('/api/diagnostics/client-error', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(report),
  }).catch(() => undefined);
}

/** 安装全局异常监听（捕获未处理的 Promise 拒绝等）。 */
export function installGlobalErrorHooks(): void {
  window.addEventListener('unhandledrejection', (event) => {
    reportClientError(event.reason);
  });
}
