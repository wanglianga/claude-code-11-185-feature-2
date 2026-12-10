/**
 * shared/content/noticeTemplates.ts
 *
 * 公开告示模板（共用开放文案，源码获准公开）。
 * 议项页的公告栏、页脚说明等使用这些模板，两个入口一致。
 */

/** 公告栏模板：{title} {date} {venue} 会被替换。 */
export const NOTICE_BANNER_TEMPLATE =
  '本页议项“{title}”定于 {date} 在 {venue} 举行听证，欢迎居民届时参加，并可在意见提交截止日前通过本页提交意见。';

/** 页脚说明：两个公开入口展示同一段文字。 */
export const FOOTER_NOTE =
  '本页内容由听证主持端统一发布，官方站与合作社区自托管页内容一致。' +
  '页面使用的共用组件源码已获准公开，随公开交付提供的获准出处可供离线核对。';

/** 补开听证日公告模板。 */
export const MAKEUP_NOTICE_TEMPLATE =
  '经居民申请、主持人受理并获准，本议项听证改期至 {date} 举行，该日已列入获准补开听证日表。';

/** 意见提交截止提示模板。 */
export const OPINION_DEADLINE_TEMPLATE =
  '意见提交截止日为 {deadline}。逾期提交的意见将顺延至下一轮办理。';

/** 答复公示截止提示模板。 */
export const REPLY_DEADLINE_TEMPLATE =
  '主持人将在 {deadline} 前完成办理，获准答复将在本页公示。';

/** 异常提示：详情页错误边界向居民展示的公开文案。 */
export const PUBLIC_ERROR_NOTICE =
  '本议项的部分信息暂时无法展示，主持端已记录该情况。您可以继续浏览其他议项，或稍后再试。';

/** 把模板中的占位符替换为实际值。 */
export function renderTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  let out = template;
  for (const [key, value] of Object.entries(values)) {
    out = out.split(`{${key}}`).join(value);
  }
  return out;
}
