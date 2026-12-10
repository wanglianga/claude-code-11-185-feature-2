/**
 * src/private/review/forbiddenPatterns.ts
 *
 * 【内部资料，不随公开交付提供】
 *
 * 答复内容的内部审核规则表。这些规则属于内部审核逻辑，
 * 其路径与行信息不会出现在任何公开诊断材料中。
 */

/** 一条内部审核规则。 */
export interface ForbiddenPattern {
  readonly id: string;
  readonly pattern: RegExp;
  /** 内部审核意见（不公开）。 */
  readonly internalNote: string;
}

/** 内部禁用内容规则：答复中不得出现未获准的引用与表述。 */
export const FORBIDDEN_PATTERNS: readonly ForbiddenPattern[] = [
  {
    id: 'internal-minutes',
    pattern: /内部纪要|内部会议记录/,
    internalNote: '答复不得引用内部纪要，只能引用获准公开文件。',
  },
  {
    id: 'classified',
    pattern: /机密|秘密|不予公开/,
    internalNote: '答复不得出现密级表述。',
  },
  {
    id: 'undisclosed-draft',
    pattern: /未公开草案|送审稿/,
    internalNote: '答复不得引用未公开草案。',
  },
  {
    id: 'personal-data',
    pattern: /身份证号|手机号\d{6,}/,
    internalNote: '答复不得包含可识别个人的信息。',
  },
];

/** 内部审核结论的保留期限（天），仅内部使用。 */
export const REVIEW_RETENTION_DAYS = 730;
