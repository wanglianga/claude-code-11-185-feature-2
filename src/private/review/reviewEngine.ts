/**
 * src/private/review/reviewEngine.ts
 *
 * 【内部资料，不随公开交付提供】
 *
 * 答复内容的内部审核引擎。主持人在主持端提交答复前，
 * 答复文本先经过本引擎审核；命中内部规则的答复会被拒绝，
 * 引擎抛出 ReviewViolationError，由主持端错误边界记录。
 *
 * 本模块的路径与行信息属于私有信息：公开交付的诊断材料中
 * 不会出现本模块的任何踪迹。
 */

import { FORBIDDEN_PATTERNS } from './forbiddenPatterns';

/** 内部审核违规异常。 */
export class ReviewViolationError extends Error {
  readonly ruleId: string;

  constructor(ruleId: string, internalNote: string) {
    super(`答复未通过内部审核 [${ruleId}]: ${internalNote}`);
    this.name = 'ReviewViolationError';
    this.ruleId = ruleId;
  }
}

/** 内部审核上下文（仅内部记录）。 */
export interface ReviewContext {
  readonly operator: string;
  readonly opinionId: string;
  readonly at: string;
}

/**
 * 审核答复文本。命中任一内部规则即抛出 ReviewViolationError。
 * 审核通过的答复可以提交到服务端进入公示流程。
 */
export function reviewReplyBody(body: string, context: ReviewContext): void {
  const text = String(body ?? '');
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.pattern.test(text)) {
      logInternalReview(context, rule.id, 'rejected');
      throw new ReviewViolationError(rule.id, rule.internalNote);
    }
  }
  logInternalReview(context, 'all', 'approved');
}

/** 内部审核日志：输出到控制台，由内部运维收集。 */
function logInternalReview(
  context: ReviewContext,
  ruleId: string,
  verdict: 'approved' | 'rejected',
): void {
  // 内部审核日志不进入公开诊断材料。
  console.info(
    `[internal-review] ${context.at} ${context.operator} ` +
    `opinion=${context.opinionId} rule=${ruleId} verdict=${verdict}`,
  );
}
