/**
 * src/app/App.tsx
 *
 * 居民端应用（官方站与社区自托管页共用）。
 * 提供议项列表、议项详情（含获准答复与已受理书面陈述可选播音）、
 * 意见提交，以及 #/history 陈述许可历史页。
 */

import React, { useEffect, useState } from 'react';
import type { AgendaDetail } from './statementTypes';
import { AgendaList } from '../../shared/agenda/AgendaList';
import { AgendaItemCard } from '../../shared/agenda/AgendaItemCard';
import { OpinionForm } from '../../shared/agenda/OpinionForm';
import { PUBLICATION_RULES } from '../../shared/content/guidelines';
import { FAQ_ENTRIES } from '../../shared/content/faq';
import { FOOTER_NOTE } from '../../shared/content/noticeTemplates';
import { fetchAgenda, fetchAgendaItem, submitOpinion } from './api';
import { ErrorBoundary } from './ErrorBoundary';
import { StatementSection } from './StatementSection';
import { HistoryView } from './HistoryView';

export interface ResidentAppProps {
  readonly siteTitle: string;
  readonly locale: string;
  readonly banner?: string;
}

function isHistoryHash(hash: string): boolean {
  return hash.startsWith('#/history');
}

/** 居民端应用。 */
export function ResidentApp(props: ResidentAppProps): React.JSX.Element {
  const [items, setItems] = useState<Awaited<ReturnType<typeof fetchAgenda>> | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AgendaDetail | null>(null);
  const [hash, setHash] = useState<string>(() =>
    typeof window === 'undefined' ? '' : window.location.hash,
  );

  useEffect(() => {
    fetchAgenda().then(setItems).catch(() => setItems([]));
  }, []);

  useEffect(() => {
    const onHashChange = (): void => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!openId || isHistoryHash(hash)) { setDetail(null); return; }
    fetchAgendaItem(openId).then(setDetail).catch(() => setDetail(null));
  }, [openId, hash]);

  async function reloadDetail(): Promise<void> {
    if (!openId) return;
    const fresh = await fetchAgendaItem(openId);
    setDetail(fresh);
  }

  if (isHistoryHash(hash)) {
    return (
      <HistoryView
        onBack={() => {
          window.location.hash = '';
          setHash('');
        }}
      />
    );
  }

  return (
    <div className="site">
      <header className="site__header">
        <h1>{props.siteTitle}</h1>
        {props.banner ? <p className="site__banner">{props.banner}</p> : null}
        <nav className="site__nav">
          <a className="site__history-link" href="#/history" data-testid="history-link">
            陈述与播音许可历史页 →
          </a>
        </nav>
      </header>
      <main>
        {openId === null ? (
          <section>
            <h2>进行中的议项</h2>
            {items === null ? <p>加载中…</p> : (
              <AgendaList items={items} locale={props.locale} onOpen={setOpenId} />
            )}
            <h2>答复公示规则</h2>
            <ul>
              {PUBLICATION_RULES.map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
            <h2>常见问题</h2>
            <dl>
              {FAQ_ENTRIES.map((f) => (
                <React.Fragment key={f.question}>
                  <dt>{f.question}</dt>
                  <dd>{f.answer}</dd>
                </React.Fragment>
              ))}
            </dl>
          </section>
        ) : (
          <section>
            <button type="button" data-testid="back-to-list" onClick={() => setOpenId(null)}>
              ← 返回议项列表
            </button>
            <ErrorBoundary key={openId}>
              {detail ? (
                <>
                  <AgendaItemCard item={detail} locale={props.locale} />
                  <ErrorBoundary>
                    <StatementSection statements={detail.statements ?? []} />
                  </ErrorBoundary>
                  <h3>提交意见</h3>
                  <OpinionForm
                    onSubmit={async (draft) => {
                      await submitOpinion({ agendaId: detail.id, ...draft });
                      await reloadDetail();
                      return true;
                    }}
                  />
                </>
              ) : (
                <p>加载中…</p>
              )}
            </ErrorBoundary>
          </section>
        )}
      </main>
      <footer className="site__footer">{FOOTER_NOTE}</footer>
    </div>
  );
}
