/**
 * shared/agenda/types.ts
 *
 * 议项与意见的公开数据类型（共用开放组件，源码获准公开）。
 * 两个公开入口与主持端共用同一套类型定义。
 */

/** 议项（听证议题）的公开视图。 */
export interface AgendaItem {
  /** 议项标识，例如 `agenda-noise-binhe`。 */
  readonly id: string;
  /** 议项标题。 */
  readonly title: string;
  /** 议项摘要，向居民公开展示。 */
  readonly summary: string;
  /** 听证地点。 */
  readonly venue: string;
  /** 听证日期原始字符串（`YYYY-MM-DD`），由日期组件负责解析。 */
  readonly hearingDate: string;
  /** 主办单位。 */
  readonly organizer: string;
  /** 已获准公开的答复列表。 */
  readonly approvedReplies: readonly ApprovedReply[];
}

/** 一条获准公开的答复。 */
export interface ApprovedReply {
  readonly id: string;
  /** 对应的居民意见标识。 */
  readonly opinionId: string;
  /** 获准公开的答复正文。 */
  readonly body: string;
  /** 答复公示时间（ISO 字符串）。 */
  readonly publishedAt: string;
}

/** 居民提交的意见（申请）。 */
export interface OpinionDraft {
  readonly agendaId: string;
  readonly nickname: string;
  readonly contact: string;
  readonly body: string;
}

/** 意见在办理流程中的公开状态。 */
export type OpinionStatus =
  | 'received'   // 已收到，待受理
  | 'accepted'   // 已受理，办理中
  | 'replied';   // 已答复并获准公开
