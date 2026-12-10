import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

/**
 * Vite 配置工厂。
 *
 * 三个入口共用同一份配置，由环境变量选择：
 *  - ENTRY=official|community|host  选择入口 html 与注入的入口标识
 *  - RELEASE / ISSUE                注入发行号与发行批次（用于诊断上报）
 *
 * 两个公开入口（official/community）的产物文件名完全一致：
 * assets/app.js、assets/app.css、index.html。
 */
const ENTRY = process.env.ENTRY ?? 'official';
const RELEASE = process.env.RELEASE ?? '0.0.0-dev';
const ISSUE = process.env.ISSUE ?? 'dev';

export default defineConfig({
  plugins: [react()],
  define: {
    __ENTRY__: JSON.stringify(ENTRY),
    __RELEASE__: JSON.stringify(RELEASE),
    __ISSUE__: JSON.stringify(ISSUE),
  },
  build: {
    sourcemap: true,
    minify: 'esbuild',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: resolve(__dirname, `entries/${ENTRY}.html`),
      output: {
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith('.css')) return 'assets/app.css';
          return 'assets/[name][extname]';
        },
      },
    },
  },
  server: {
    port: 5173,
    // 本地开发时把 API 与媒体请求代理到本机服务端（默认官方入口 8080）。
    proxy: {
      '/api': {
        target: process.env.API_TARGET ?? 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
    },
  },
});
