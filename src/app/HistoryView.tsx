/**
 * src/app/HistoryView.tsx
 *
 * 公开“陈述与许可历史页”（哈希路由 #/history，官方站与社区入口共用）。
 * 访客可从这里打开同一份陈述、播放当前仍授权的句子、查看逐句
 * 许可与撤回时间线。本页与详情页使用同一套安全组件与服务端许可边界：
 * 任何已撤回/未授权句子都不会出现媒体地址或播放器。
 */

import React, { useEffect, useState } from 'react';
import type { PublicStatement } from './statementTypes';
import { fetchStatements } from './statementApi';
import { StatementSection } from './StatementSection';
import { FOOTER_NOTE } from '../../shared/content/noticeTemplates';

export interface HistoryViewProps {
  readonly onBack: () => void;
}

/** 陈述许可历史页。 */
export function HistoryView(props: HistoryViewProps): React.JSX.Element {
  const [statements, setStatements] = useState<PublicStatement[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchStatements()
      .then((list) => {
        if (!cancelled) setStatements(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="site history-view" data-testid="history-view">
      <header className="site__header">
        <h1>书面陈述与播音许可历史</h1>
        <p className="history-view__intro">
          这里公开每份已受理书面陈述的文字、字幕、合法出处与逐句播音许可状态。
          只有居民逐句授权且未撤回的句子可以播放；撤回即时生效，不影响其他已准段落。
        </p>
        <button type="button" className="history-view__back" data-testid="history-back" onClick={props.onBack}>
          ← 返回听证议项页
        </button>
      </header>

      <main>
        {loadError ? <p role="alert">历史加载失败：{loadError}</p> : null}
        {statements === null && !loadError ? <p>加载中…</p> : null}
        {statements !== null && statements.length === 0 ? <p>暂无已受理书面陈述。</p> : null}
        {statements !== null && statements.length > 0 ? <StatementSection statements={statements} /> : null}
      </main>

      <footer className="site__footer">{FOOTER_NOTE}</footer>
    </div>
  );
}
