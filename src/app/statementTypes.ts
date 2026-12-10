/**
 * src/app/statementTypes.ts
 *
 * 已受理书面陈述与逐句播音许可的前端类型（居民端/历史页共用）。
 * 与 server/store.mjs 的 publicStatement 视图对应；
 * 公开视图中 mediaUrl 仅在该句“当前仍授权且未撤回”时非空。
 */

import type { AgendaItem } from '../../shared/agenda/types';

/** 议项详情：共用议项类型 + 服务端附带的书面陈述。 */
export type AgendaDetail = AgendaItem & {
  readonly statements?: readonly PublicStatement[];
};

/** 录音中的可辨声标信息。 */
export interface MarkerInfo {
  readonly id: string;
  readonly frequencyHz: number;
  readonly label: string;
}

/** 单句的许可范围。 */
export interface SegmentConsent {
  /** 文字可公开（书面陈述/字幕）。 */
  readonly publicText: boolean;
  /** 录音可公开播放（仅获逐句授权且未撤回的句子）。 */
  readonly publicAudio: boolean;
  /** 记录员可调阅内部原录音。 */
  readonly recorderOriginalAccess: boolean;
  /** 授权依据说明（合法出处的一部分）。 */
  readonly basis: string;
}

/** 字幕 cue：时间相对于该句裁剪片段起点（秒）。 */
export interface CaptionCue {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** 一个声段（一句陈述或一段接话）。 */
export interface StatementSegment {
  readonly id: string;
  readonly index: number;
  readonly speaker: string;
  readonly speakerRole: string;
  /** 该句文字（书面陈述正文 / 字幕文本来源）。 */
  readonly text: string;
  /** 在完整原录音中的起止秒。 */
  readonly startSec: number;
  readonly endSec: number;
  readonly marker: MarkerInfo;
  readonly consent: SegmentConsent;
  readonly caption: CaptionCue | null;
  readonly withdrawn: boolean;
  readonly withdrawnAt: string | null;
  readonly withdrawReason: string | null;
  /** 公开裁剪媒体地址；未授权或已撤回时为 null。 */
  readonly mediaUrl: string | null;
}

/** 合法出处/录音来源元数据。 */
export interface StatementProvenance {
  readonly kind: string;
  readonly sourceTitle: string;
  readonly sourceFile: string;
  readonly recordedAt: string;
  readonly location: string;
  readonly keeper: string;
  readonly language: string;
  readonly sampleRateHz: number;
  readonly channels: number;
  readonly note: string;
}

/** 许可/撤回时间线事件（公开安全视图）。 */
export interface ConsentEvent {
  readonly type: 'submitted' | 'accepted' | 'consent-recorded' | 'withdrawn' | string;
  readonly at: string;
  readonly segmentId: string | null;
  readonly label: string;
  readonly detail: string;
}

/** 书面陈述公开视图。 */
export interface PublicStatement {
  readonly id: string;
  readonly agendaId: string;
  readonly title: string;
  readonly residentName: string;
  readonly status: string;
  readonly submittedAt: string;
  readonly acceptedAt: string;
  readonly recorder: string;
  /** 许可修订号：任何单句撤回都会递增。 */
  readonly rev: number;
  readonly updatedAt: string;
  readonly provenance: StatementProvenance;
  readonly segments: readonly StatementSegment[];
  readonly events: readonly ConsentEvent[];
  readonly playableCount: number;
}
