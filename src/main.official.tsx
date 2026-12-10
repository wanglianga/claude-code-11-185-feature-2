/**
 * src/main.official.tsx
 *
 * 官方站入口。与社区入口使用完全相同的居民端应用与共用组件，
 * 仅站点引导代码不同。引导模块在入口最先引入，官方站引导
 * 代码很短，因此共用组件在本入口产物中的生成位置靠前。
 */

import { bootstrapSite, SITE_TITLE, SITE_LOCALE } from './entries/officialPrelude';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ResidentApp } from './app/App';
import { installGlobalErrorHooks } from './app/diagnostics';
import './styles.css';

installGlobalErrorHooks();
bootstrapSite();

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <ResidentApp siteTitle={SITE_TITLE} locale={SITE_LOCALE} />,
  );
}
