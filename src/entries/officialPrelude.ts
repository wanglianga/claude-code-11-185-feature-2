/**
 * src/entries/officialPrelude.ts
 *
 * 官方站引导代码（入口专用，非获准公开出处）。
 * 官方站的引导逻辑很轻：只设置站点标识与标题。
 */

/** @license 社区听证官方站构建 */

/** 官方站入口标识。 */
export const SITE_KIND = 'official' as const;

/** 官方站展示名称。 */
export const SITE_TITLE = '社区听证 · 官方站';

/** 官方站默认语言。 */
export const SITE_LOCALE = 'zh-CN';

/**
 * 模块级副作用：把官方站标识写到文档根上。
 * 该副作用保证本引导模块在产物中位于最前（入口最先引入），
 * 社区入口的引导代码更长，两个入口的共用组件生成位置因此不同。
 */
document.documentElement.dataset.site = SITE_KIND;

/** 官方站引导：写入站点标识，供页面页眉使用。 */
export function bootstrapSite(): void {
  document.title = SITE_TITLE;
}
