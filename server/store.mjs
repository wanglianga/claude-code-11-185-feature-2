/**
 * server/store.mjs
 *
 * JSON 文件存储：议项、意见、主持人账号与令牌。
 * 仅用于本演示的隔离开发与测试，不作为生产配置。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { STATEMENT_FIXTURES } from './statementFixture.mjs';

const DATA_DIR = path.resolve('data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function hashPassword(password, salt) {
  return crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
}

/** 由规范样本元数据构造运行期书面陈述记录（含撤回状态与许可修订号）。 */
function seedStatements() {
  return STATEMENT_FIXTURES.map((spec) => ({
    id: spec.id,
    agendaId: spec.agendaId,
    title: spec.title,
    residentName: spec.residentName,
    residentRef: spec.residentRef,
    status: spec.status,
    submittedAt: spec.submittedAt,
    acceptedAt: spec.acceptedAt,
    recorder: spec.recorder,
    originalFile: spec.originalFile,
    provenance: { ...spec.provenance },
    rev: 1, // 许可状态修订号：任何撤回都 +1，驱动缓存与前端刷新
    updatedAt: spec.acceptedAt,
    segments: spec.segments.map((s) => ({
      id: s.id,
      index: s.index,
      speaker: s.speaker,
      speakerRole: s.speakerRole,
      text: s.text,
      startSec: s.startSec,
      endSec: s.endSec,
      marker: { ...s.marker },
      consent: { ...s.consent },
      caption: { ...s.caption },
      withdrawn: false,
      withdrawnAt: null,
      withdrawReason: null,
      withdrawnBy: null,
    })),
    events: spec.initialEvents.map((e) => ({ ...e })),
  }));
}

/** 初始种子数据。 */
function seed() {
  const salt = crypto.randomBytes(8).toString('hex');
  return {
    agenda: [
      {
        id: 'agenda-noise-binhe',
        title: '滨河路夜间施工噪声听证',
        summary: '就滨河路改造工程夜间施工时段与噪声控制措施公开听取居民意见。',
        venue: '社区活动中心二层听证室',
        hearingDate: '2026-12-20',
        organizer: '滨河路改造项目部',
      },
      {
        id: 'agenda-parking-oldtown',
        title: '老城区停车收费调整听证',
        summary: '就老城区路侧停车收费时段与费率调整方案公开听取居民意见。',
        venue: '老城东街 12 号会议室',
        // 演示用异常数据：公历中不存在该日期，公开日期组件会抛出 HearingDateError。
        hearingDate: '2026-02-30',
        organizer: '区停车管理办公室',
      },
      {
        id: 'agenda-garden-renovation',
        title: '社区花园改造方案听证',
        summary: '就社区中心花园改造方案（植被调整与休憩设施增设）公开听取居民意见。',
        venue: '社区服务中心多功能厅',
        hearingDate: '2027-01-15',
        organizer: '社区园林工作站',
      },
    ],
    opinions: [
      {
        id: 'op-seed-1',
        agendaId: 'agenda-garden-renovation',
        nickname: '梧桐里居民',
        contact: '',
        body: '建议保留花园东侧的两棵老树，树下增设靠背座椅，方便老人晨练后休息。',
        status: 'replied',
        submittedAt: '2026-12-01T09:20:00.000Z',
        reply: {
          body: '已采纳。改造方案已保留东侧两棵老树，并在树荫下增设四组靠背座椅。',
          publishedAt: '2026-12-03T02:00:00.000Z',
        },
      },
    ],
    host: {
      username: 'host',
      salt,
      passwordHash: hashPassword('Hearing-2026!', salt),
    },
    statements: seedStatements(),
    tokens: {},
  };
}

export class Store {
  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(DB_FILE)) {
      this.db = seed();
      this.save();
    } else {
      this.db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    }
  }

  save() {
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2));
    fs.renameSync(tmp, DB_FILE);
  }

  listAgenda() {
    return this.db.agenda.map((item) => this.publicAgenda(item));
  }

  getAgenda(id) {
    const item = this.db.agenda.find((a) => a.id === id);
    return item ? this.publicAgenda(item) : null;
  }

  /** 公开视图：附带获准答复与已受理书面陈述（含逐句许可范围）。 */
  publicAgenda(item) {
    const approvedReplies = this.db.opinions
      .filter((op) => op.agendaId === item.id && op.status === 'replied' && op.reply)
      .map((op) => ({
        id: `reply-${op.id}`,
        opinionId: op.id,
        body: op.reply.body,
        publishedAt: op.reply.publishedAt,
      }));
    return {
      ...item,
      approvedReplies,
      statements: this.listPublicStatementsForAgenda(item.id),
    };
  }

  addOpinion({ agendaId, nickname, contact, body }) {
    const id = `op-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const opinion = {
      id,
      agendaId,
      nickname,
      contact,
      body,
      status: 'received',
      submittedAt: new Date().toISOString(),
    };
    this.db.opinions.push(opinion);
    this.save();
    return opinion;
  }

  listOpinions() {
    return this.db.opinions;
  }

  getOpinion(id) {
    return this.db.opinions.find((op) => op.id === id) ?? null;
  }

  acceptOpinion(id) {
    const op = this.getOpinion(id);
    if (!op) return null;
    if (op.status === 'received') {
      op.status = 'accepted';
      this.save();
    }
    return op;
  }

  replyOpinion(id, body) {
    const op = this.getOpinion(id);
    if (!op) return null;
    op.status = 'replied';
    op.reply = { body, publishedAt: new Date().toISOString() };
    this.save();
    return op;
  }

  // ---------------------------------------------------------------------------
  // 已受理书面陈述与逐句播音许可
  // ---------------------------------------------------------------------------

  getStatement(id) {
    return this.db.statements.find((s) => s.id === id) ?? null;
  }

  /** 主持端内部视图：完整陈述记录（含未授权段落与原录音文件名）。 */
  listHostStatements() {
    return this.db.statements;
  }

  /** 按声段 id 定位（陈述 + 段落）。 */
  findSegment(segmentId) {
    for (const statement of this.db.statements) {
      const segment = statement.segments.find((s) => s.id === segmentId);
      if (segment) return { statement, segment };
    }
    return null;
  }

  /**
   * 公开安全视图：
   *  - 文字、字幕、声标说明与合法出处照常下发；
   *  - mediaUrl 仅在“该句当前仍授权公开播音且未撤回”时出现；
   *  - 绝不包含原录音路径或任何未授权裁剪片段地址。
   */
  publicStatement(stmt) {
    return {
      id: stmt.id,
      agendaId: stmt.agendaId,
      title: stmt.title,
      residentName: stmt.residentName,
      status: stmt.status,
      submittedAt: stmt.submittedAt,
      acceptedAt: stmt.acceptedAt,
      recorder: stmt.recorder,
      rev: stmt.rev,
      updatedAt: stmt.updatedAt,
      provenance: { ...stmt.provenance },
      segments: stmt.segments.map((s) => ({
        id: s.id,
        index: s.index,
        speaker: s.speaker,
        speakerRole: s.speakerRole,
        text: s.text,
        startSec: s.startSec,
        endSec: s.endSec,
        marker: { ...s.marker },
        consent: { ...s.consent },
        caption: s.caption ? { ...s.caption } : null,
        withdrawn: Boolean(s.withdrawn),
        withdrawnAt: s.withdrawnAt ?? null,
        withdrawReason: s.withdrawReason ?? null,
        mediaUrl:
          s.consent.publicAudio && !s.withdrawn
            ? `/api/public/segments/${encodeURIComponent(s.id)}/media?v=${stmt.rev}`
            : null,
      })),
      events: stmt.events.map((e) => ({
        type: e.type,
        at: e.at,
        segmentId: e.segmentId ?? null,
        label: e.label,
        detail: e.detail ?? '',
      })),
      playableCount: stmt.segments.filter((s) => s.consent.publicAudio && !s.withdrawn).length,
    };
  }

  listPublicStatements() {
    return this.db.statements.map((s) => this.publicStatement(s));
  }

  listPublicStatementsForAgenda(agendaId) {
    return this.db.statements
      .filter((s) => s.agendaId === agendaId)
      .map((s) => this.publicStatement(s));
  }

  /**
   * 撤回单个声段的公开播音授权。
   * 只改这一段与所属陈述的 rev；其他段落的授权与媒体不受影响。
   * 幂等：已撤回时返回 changed:false。
   */
  withdrawSegment(statementId, segmentId, { reason = '', operator = 'host' } = {}) {
    const stmt = this.getStatement(statementId);
    if (!stmt) return null;
    const seg = stmt.segments.find((s) => s.id === segmentId);
    if (!seg) return null;
    if (!seg.consent.publicAudio) {
      const err = new Error('该句原本就未授权公开播音，不存在可撤回的公开授权');
      err.code = 'NOT_PUBLIC_AUDIO';
      throw err;
    }
    if (seg.withdrawn) {
      return { statement: stmt, segment: seg, changed: false, at: seg.withdrawnAt, rev: stmt.rev };
    }
    const at = new Date().toISOString();
    seg.withdrawn = true;
    seg.withdrawnAt = at;
    seg.withdrawReason = String(reason ?? '').trim().slice(0, 200)
      || '陈述人通过记录员撤回该句公开播音授权';
    seg.withdrawnBy = operator;
    stmt.rev += 1;
    stmt.updatedAt = at;
    stmt.events.push({
      type: 'withdrawn',
      at,
      segmentId: seg.id,
      label: `撤回第 ${seg.index} 句（${seg.speaker}）公开播音授权`,
      detail: `操作人：${operator}；原因：${seg.withdrawReason}`,
    });
    this.save();
    return { statement: stmt, segment: seg, changed: true, at, rev: stmt.rev };
  }

  checkHost(username, password) {
    const host = this.db.host;
    if (username !== host.username) return false;
    return hashPassword(password, host.salt) === host.passwordHash;
  }

  issueToken() {
    const token = crypto.randomBytes(16).toString('hex');
    this.db.tokens[token] = Date.now();
    this.save();
    return token;
  }

  validToken(token) {
    return Boolean(token && this.db.tokens[token]);
  }
}
