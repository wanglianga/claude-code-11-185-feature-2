/**
 * src/main.host.tsx
 *
 * 主持端（内部站）入口。包含内部审核逻辑，仅供主持人与内部
 * 维护员使用；本入口的产物与诊断资料不随公开交付提供。
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { HostApp } from './host/HostApp';
import { installGlobalErrorHooks } from './app/diagnostics';
import './styles.css';

installGlobalErrorHooks();

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(<HostApp />);
}
