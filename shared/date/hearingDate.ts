/**
 * shared/date/hearingDate.ts
 *
 * 听证日期组件（共用开放组件，源码获准向公众公开）。
 *
 * 该模块是官方站与合作社区自托管页共同使用的日期计算组件：
 *  - 解析议项的听证日期字符串（公开日历格式 `YYYY-MM-DD`）；
 *  - 依据公开的停办日表与补开日表判断听证日是否有效；
 *  - 计算居民意见提交截止日与获准答复公示日。
 *
 * 模块内不包含任何内部审核逻辑；审核逻辑位于主持端私有目录，
 * 不会随公开交付的获准出处一起发布。
 */

import { APPROVED_MAKEUP_DATES } from './approvedMakeupDates';
import { SUSPENDED_DAYS, PUBLIC_HOLIDAYS } from './hearingCalendar';

/** 听证日期解析或校验失败时抛出的公开异常。 */
export class HearingDateError extends Error {
  readonly code: string;

  constructor(message: string, code = 'HEARING_DATE_INVALID') {
    super(message);
    this.name = 'HearingDateError';
    this.code = code;
  }
}

/** 一个经过校验的听证日期。 */
export interface HearingDate {
  /** 公历年，例如 2026。 */
  readonly year: number;
  /** 公历月，1-12。 */
  readonly month: number;
  /** 公历日，1-31。 */
  readonly day: number;
  /** 规范化的 ISO 形式，例如 `2026-12-20`。 */
  readonly iso: string;
  /** 该日是否为补开听证日（获准改期后的听证日）。 */
  readonly makeup: boolean;
}

/** 每月天数的常数表（平年）。 */
const DAYS_IN_MONTH: readonly number[] = [
  31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
];

/** 判断闰年。听证日历覆盖 2025-2027 年，均非闰年，但组件保持通用。 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 返回某年某月的天数。 */
export function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) return 29;
  const days = DAYS_IN_MONTH[month - 1];
  if (days === undefined) {
    throw new HearingDateError(`月份超出范围: ${month}`, 'HEARING_MONTH_RANGE');
  }
  return days;
}

/** 把 yyyy/m/d 规范化为两位月、两位日的 ISO 形式。 */
export function toIsoDate(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/**
 * 解析听证日期字符串。
 *
 * 这是公开异常 `HearingDateError` 的主要抛出点：议项数据中的听证日期
 * 若不是合法的公历日期（例如 `2026-02-30`），这里会抛出异常，
 * 并由调用链上层的共用组件捕获或继续上抛。
 *
 * @param raw 议项数据中的听证日期原始字符串，期望格式 `YYYY-MM-DD`。
 * @returns 经过校验的 {@link HearingDate}。
 * @throws {HearingDateError} 当字符串无法解析或日期在公历中不存在。
 */
export function parseHearingDate(raw: string): HearingDate {
  const text = String(raw ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) {
    throw new HearingDateError(`无法识别的听证日期: ${text}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    throw new HearingDateError(`无法识别的听证日期: ${text}`);
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    throw new HearingDateError(`无法识别的听证日期: ${text}`);
  }
  const iso = toIsoDate(year, month, day);
  return { year, month, day, iso, makeup: APPROVED_MAKEUP_DATES.has(iso) };
}

/**
 * 判断某个 ISO 日期是否为停办日（公众假期或公告的暂停听证日）。
 * 停办日表是公开数据，随获准出处一起发布。
 */
export function isSuspendedDay(iso: string): boolean {
  return SUSPENDED_DAYS.has(iso) || PUBLIC_HOLIDAYS.has(iso);
}

/**
 * 校验听证日可以举行听证：既不是公众假期也不是停办日，
 * 除非该日已被列入获准补开听证日表。
 *
 * @throws {HearingDateError} 当听证日落在停办日且未获准补开。
 */
export function assertHearingDaySchedulable(date: HearingDate): void {
  if (date.makeup) return;
  if (isSuspendedDay(date.iso)) {
    throw new HearingDateError(`听证日落在停办日: ${date.iso}`, 'HEARING_DAY_SUSPENDED');
  }
}

/** 在 ISO 日期上加减天数，返回新的 ISO 日期。 */
export function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d) + delta * 86_400_000;
  const t = new Date(utc);
  return toIsoDate(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * 计算居民意见提交截止日：听证日前第 7 个日历日。
 * 若截止日落在停办日，则顺延到下一个工作日。
 */
export function computeOpinionDeadline(date: HearingDate): string {
  let cursor = addDays(date.iso, -7);
  while (isSuspendedDay(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

/**
 * 计算获准答复的最迟公示日：听证日后第 10 个日历日。
 * 与 {@link computeOpinionDeadline} 一样跳过停办日。
 */
export function computeReplyPublishDeadline(date: HearingDate): string {
  let cursor = addDays(date.iso, 10);
  while (isSuspendedDay(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

/**
 * 汇总一个议项的全部关键日期。这是详情页 DeadlineBadge
 * 等共用组件的主要数据来源。
 */
export function describeHearingSchedule(rawDate: string): {
  hearing: HearingDate;
  opinionDeadline: string;
  replyPublishDeadline: string;
} {
  const hearing = parseHearingDate(rawDate);
  assertHearingDaySchedulable(hearing);
  return {
    hearing,
    opinionDeadline: computeOpinionDeadline(hearing),
    replyPublishDeadline: computeReplyPublishDeadline(hearing),
  };
}
