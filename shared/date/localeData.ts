/**
 * shared/date/localeData.ts
 *
 * 听证日历的多语言展示数据（共用开放数据，源码获准公开）。
 *
 * 官方站默认使用中文展示，合作社区自托管页可按社区习惯切换
 * 语言。两个入口使用同一份数据，保证同一听证日在两边页面上
 * 的展示完全一致。
 */

/** 支持的语言标识。 */
export type SupportedLocale = 'zh-CN' | 'zh-HK' | 'en-US' | 'en-GB';

/** 单个语言的展示数据。 */
export interface LocalePack {
  /** 语言自描述名称。 */
  readonly selfName: string;
  /** 月份全称，索引 0 为一月。 */
  readonly months: readonly string[];
  /** 星期全称，索引 0 为星期日。 */
  readonly weekdays: readonly string[];
  /** 星期简称。 */
  readonly weekdaysShort: readonly string[];
  /** 日期展示模板，`{Y}` `{M}` `{D}` `{W}` 会被替换。 */
  readonly datePattern: string;
  /** “截止”提示用语。 */
  readonly deadlineLabel: string;
  /** “补开听证日”提示用语。 */
  readonly makeupLabel: string;
  /** “日期待定”提示用语。 */
  readonly pendingLabel: string;
}

const zhCN: LocalePack = {
  selfName: '简体中文',
  months: [
    '一月', '二月', '三月', '四月', '五月', '六月',
    '七月', '八月', '九月', '十月', '十一月', '十二月',
  ],
  weekdays: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'],
  weekdaysShort: ['日', '一', '二', '三', '四', '五', '六'],
  datePattern: '{Y}年{M}月{D}日 星期{W}',
  deadlineLabel: '意见提交截止',
  makeupLabel: '补开听证日',
  pendingLabel: '日期待定',
};

const zhHK: LocalePack = {
  selfName: '繁體中文',
  months: [
    '一月', '二月', '三月', '四月', '五月', '六月',
    '七月', '八月', '九月', '十月', '十一月', '十二月',
  ],
  weekdays: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'],
  weekdaysShort: ['日', '一', '二', '三', '四', '五', '六'],
  datePattern: '{Y}年{M}月{D}日 星期{W}',
  deadlineLabel: '意見提交截止',
  makeupLabel: '補開聽證日',
  pendingLabel: '日期待定',
};

const enUS: LocalePack = {
  selfName: 'English (US)',
  months: [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ],
  weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  weekdaysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  datePattern: '{W}, {M} {D}, {Y}',
  deadlineLabel: 'Comment deadline',
  makeupLabel: 'Rescheduled hearing day',
  pendingLabel: 'Date to be announced',
};

const enGB: LocalePack = {
  selfName: 'English (UK)',
  months: [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ],
  weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  weekdaysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  datePattern: '{W}, {D} {M} {Y}',
  deadlineLabel: 'Comment deadline',
  makeupLabel: 'Rescheduled hearing day',
  pendingLabel: 'Date to be announced',
};

/** 所有支持语言的数据表。 */
export const LOCALE_PACKS: Readonly<Record<SupportedLocale, LocalePack>> = {
  'zh-CN': zhCN,
  'zh-HK': zhHK,
  'en-US': enUS,
  'en-GB': enGB,
};

/** 默认语言：官方站与社区站一致。 */
export const DEFAULT_LOCALE: SupportedLocale = 'zh-CN';

/** 取某个语言的数据包，未知语言回退到默认语言。 */
export function getLocalePack(locale: string): LocalePack {
  const pack = (LOCALE_PACKS as Record<string, LocalePack>)[locale];
  return pack ?? LOCALE_PACKS[DEFAULT_LOCALE];
}
