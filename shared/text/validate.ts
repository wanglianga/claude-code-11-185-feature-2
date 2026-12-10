/**
 * shared/text/validate.ts
 *
 * 意见与答复的公开校验组件（共用开放组件，源码获准公开）。
 *
 * 这里只包含面向公众的格式校验（长度、必填、明显占位符），
 * 不包含任何内容审核规则；内容审核属于主持端私有逻辑，
 * 不会进入公开交付的获准出处。
 */

/** 意见正文的最小与最大长度。 */
export const OPINION_BODY_MIN = 10;
export const OPINION_BODY_MAX = 2000;

/** 称呼的最小与最大长度。 */
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 24;

/** 校验称呼，返回错误文案；合法时返回 null。 */
export function validateNickname(nickname: string): string | null {
  const text = nickname.trim();
  if (text.length < NICKNAME_MIN) return '称呼太短，请至少填写两个字。';
  if (text.length > NICKNAME_MAX) return '称呼太长，请控制在二十四个字以内。';
  return null;
}

/** 校验意见正文，返回错误文案；合法时返回 null。 */
export function validateOpinionBody(body: string): string | null {
  const text = body.trim();
  if (text.length < OPINION_BODY_MIN) {
    return `意见内容太短，请至少填写 ${OPINION_BODY_MIN} 个字，方便主持人理解您的诉求。`;
  }
  if (text.length > OPINION_BODY_MAX) {
    return `意见内容太长，请控制在 ${OPINION_BODY_MAX} 个字以内。`;
  }
  return null;
}

/** 去掉首尾空白并压缩连续空白字符。 */
export function normalizeWhitespace(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

/** 把长文本截断为摘要，超出部分用省略号表示。 */
export function summarize(text: string, maxLength: number): string {
  const clean = normalizeWhitespace(text);
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength)}…`;
}
