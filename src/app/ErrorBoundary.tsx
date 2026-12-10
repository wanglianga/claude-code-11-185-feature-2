/**
 * src/app/ErrorBoundary.tsx
 *
 * 页面错误边界：捕获渲染期异常，向居民展示公开提示文案，
 * 并把异常栈上报到本入口的诊断端点。
 */

import React from 'react';
import { reportClientError } from './diagnostics';
import { PUBLIC_ERROR_NOTICE } from '../../shared/content/noticeTemplates';

interface BoundaryState {
  readonly failed: boolean;
}

/** 错误边界组件。 */
export class ErrorBoundary extends React.Component<
  React.PropsWithChildren,
  BoundaryState
> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    reportClientError(error);
  }

  render(): React.ReactNode {
    if (this.state.failed) {
      return (
        <div className="public-error" data-testid="public-error" role="alert">
          {PUBLIC_ERROR_NOTICE}
        </div>
      );
    }
    return this.props.children;
  }
}
