/**
 * src/entries/communityPrelude.ts
 *
 * 社区自托管页引导代码（入口专用，非获准公开出处）。
 *
 * 社区自托管页的引导逻辑比官方站多，并且全部以模块级语句
 * 在入口最先执行：识别社区子站、应用社区横幅、解析社区语言
 * 偏好、登记自托管心跳。因此社区入口的页面脚本与官方站虽然
 * 文件名相同、发行号相同，但共用组件在脚本中的生成位置
 * 不同——这正是公开诊断材料需要分别记录两个入口对应关系
 * 的原因。
 */

/**
 * @license
 * 社区听证 · 合作社区自托管镜像构建
 * ====================================
 * 本入口与官方站来自同一次发布：发行号相同、脚本文件名相同、
 * 议项数据相同。本镜像构建在官方站构建的基础上附加了社区
 * 自托管引导代码（本横幅、语言偏好解析、自托管心跳等），
 * 因此同一份共用组件在本入口产物中的生成位置与官方站不同。
 * 社区维护员离线核对时，请使用公开交付中本入口专属的公开
 * 诊断材料，不要套用官方站的对应关系。
 */

/** 社区站入口标识。 */
export const SITE_KIND = 'community' as const;

/** 社区站展示名称。 */
export const SITE_TITLE = '社区听证 · 社区自托管页';

/** 社区站默认语言（可被社区偏好覆盖）。 */
export const SITE_LOCALE = 'zh-CN';

/** 社区横幅文案：提醒居民本页与官方站内容一致。 */
export const COMMUNITY_BANNER =
  '本页为合作社区自托管页，与官方站来自同一次发布，议项内容与获准答复完全一致。';

/** 社区语言偏好查询参数名。 */
const LOCALE_PARAM = 'lang';

/** 社区支持的语言列表（与共用语言数据保持一致）。 */
const SUPPORTED = ['zh-CN', 'zh-HK', 'en-US', 'en-GB'] as const;

// —— 以下为模块级引导语句，随入口最先执行 ——

// 1. 解析社区语言偏好：查询参数优先，其次浏览器语言，最后默认。
const bootParams = new URLSearchParams(window.location.search);
const bootQueryLocale = bootParams.get(LOCALE_PARAM);
const bootNavLocale = window.navigator.language;
let bootLocale: string = SITE_LOCALE;
if (bootQueryLocale && (SUPPORTED as readonly string[]).includes(bootQueryLocale)) {
  bootLocale = bootQueryLocale;
} else if ((SUPPORTED as readonly string[]).includes(bootNavLocale)) {
  bootLocale = bootNavLocale;
}

// 2. 写入站点标识与语言。
document.documentElement.dataset.site = SITE_KIND;
document.documentElement.lang = bootLocale;

// 3. 应用社区横幅元信息，标注本页为官方站内容的自托管镜像。
const bootMirrorMeta = document.createElement('meta');
bootMirrorMeta.name = 'x-community-mirror';
bootMirrorMeta.content = 'official';
document.head.appendChild(bootMirrorMeta);

// 4. 记录自托管启动时间，供社区维护员在本地排查时参考。
const bootStartedAt = new Date().toISOString();
window.name = `community-selfhost:${bootStartedAt}`;

// 5. 自托管心跳：向本入口的诊断端点报告页面已加载。
//    仅携带入口标识与发行号，不携带任何用户信息；失败静默。
fetch('/api/diagnostics/heartbeat', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ entry: SITE_KIND, at: bootStartedAt }),
}).catch(() => undefined);

/** 社区站引导：返回解析后的语言，供入口渲染使用。 */
export function bootstrapSite(): string {
  document.title = SITE_TITLE;
  return bootLocale;
}
