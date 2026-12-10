/**
 * shared/date/format.ts
 *
 * 听证日期展示组件（共用开放组件，源码获准公开）。
 *
 * 把 {@link hearingDate} 模块计算出的日程转换为页面文案。
 * 详情页的 DeadlineBadge 等共用组件通过本模块取得展示文本；
 * 本模块不捕获 HearingDateError，解析失败会原样上抛，
 * 由调用方决定是展示“日期待定”还是让错误边界接管。
 */

import {
  HearingDate,
  describeHearingSchedule,
  parseHearingDate,
} from './hearingDate';
import { getLocalePack } from './localeData';

/** 星期几（0=周日）。 */
export function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** 按语言模板格式化一个听证日期。 */
export function formatHearingDate(date: HearingDate, locale: string): string {
  const pack = getLocalePack(locale);
  return pack.datePattern
    .replace('{Y}', String(date.year))
    .replace('{M}', String(date.month))
    .replace('{D}', String(date.day))
    .replace('{W}', pack.weekdaysShort[weekdayOf(date.iso)]);
}

/**
 * 安全格式化：解析失败时返回“日期待定”而不是抛出异常。
 * 列表页使用本函数，保证单个议项的异常日期不影响整页渲染。
 */
export function formatHearingDateSafe(raw: string, locale: string): string {
  try {
    return formatHearingDate(parseHearingDate(raw), locale);
  } catch {
    return getLocalePack(locale).pendingLabel;
  }
}

/**
 * 详情页截止日徽章的完整文案。
 *
 * 本函数是公开异常链路的一环：当议项的听证日期无法解析时，
 * 异常会从 describeHearingSchedule 一路穿过本函数上抛到
 * DeadlineBadge、AgendaItemCard 等共用组件。
 */
export function formatDeadlineBadge(rawDate: string, locale: string): {
  hearingText: string;
  opinionDeadlineText: string;
  replyDeadlineText: string;
  makeupText: string | null;
} {
  const pack = getLocalePack(locale);
  const schedule = describeHearingSchedule(rawDate);
  const hearingText = formatHearingDate(schedule.hearing, locale);
  const opinionDeadlineText =
    `${pack.deadlineLabel}: ${schedule.opinionDeadline}`;
  const replyDeadlineText =
    `答复公示截止: ${schedule.replyPublishDeadline}`;
  const makeupText = schedule.hearing.makeup ? pack.makeupLabel : null;
  return { hearingText, opinionDeadlineText, replyDeadlineText, makeupText };
}
