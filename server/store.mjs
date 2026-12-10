/**
 * server/store.mjs
 *
 * JSON 文件存储：议项、意见、主持人账号与令牌。
 * 仅用于本演示的隔离开发与测试，不作为生产配置。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = path.resolve('data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function hashPassword(password, salt) {
  return crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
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

  /** 公开视图：附带获准答复。 */
  publicAgenda(item) {
    const approvedReplies = this.db.opinions
      .filter((op) => op.agendaId === item.id && op.status === 'replied' && op.reply)
      .map((op) => ({
        id: `reply-${op.id}`,
        opinionId: op.id,
        body: op.reply.body,
        publishedAt: op.reply.publishedAt,
      }));
    return { ...item, approvedReplies };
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
