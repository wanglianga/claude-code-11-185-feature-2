/**
 * server/statementFixture.mjs
 *
 * 本题的规范样本：两份“已受理书面陈述”及其现场录音分段许可元数据。
 *
 * 主样本 stmt-binhe-written-01 严格对应题目场景：
 *   - 现场录音含三个可辨声标（M1=523.25Hz / M2=659.25Hz / M3=783.99Hz）；
 *   - 声标①对应陈述人林慧的第一句：她未授权公开播音，仅记录员可调阅原录音；
 *   - 声标②对应林慧“确认后的第二句”：唯一获授权公开播放的声段；
 *   - 声标③对应另一居民赵建国的接话：他只同意公开文字，不同意播音。
 *
 * 第二份样本 stmt-garden-written-02 含两个均已授权公开播音的声段，
 * 用于验证“撤回其中一句不影响其他已准段落”的隔离性。
 *
 * 所有时间单位为秒，均相对于完整原始录音起点；裁剪片段由
 * server/mediaGenerator.mjs 按 [startSec, endSec) 精确切出。
 * 本文件是纯数据，被音频生成器、JSON 存储播种与端到端核对脚本共同引用。
 */

export const AUDIO_SAMPLE_RATE = 22050;

/** 三个主声标的频率（Hz），核对脚本用 Goertzel/DFT 识别。 */
export const MAIN_MARKERS = {
  M1: 523.25, // C5 —— 第一句（未授权公开播音）
  M2: 659.25, // E5 —— 确认后的第二句（授权公开播放）
  M3: 783.99, // G5 —— 另一居民接话（仅同意公开文字）
};

export const STATEMENT_FIXTURES = [
  {
    id: 'stmt-binhe-written-01',
    agendaId: 'agenda-noise-binhe',
    title: '书面陈述受理单 SL-2026-1210-01 · 夜间施工噪声',
    residentName: '林慧（滨河路 3 栋 502）',
    residentRef: 'resident-lin-hui',
    status: 'accepted', // 已受理的书面陈述
    submittedAt: '2026-12-08T09:12:00.000Z',
    acceptedAt: '2026-12-08T09:40:00.000Z',
    recorder: '记录员 周敏',
    originalFile: 'hearing-binhe-20261210.wav',
    provenance: {
      kind: 'hearing-field-recording',
      sourceTitle: '滨河路夜间施工噪声听证 · 现场陈述录音（本题规范样本）',
      sourceFile: 'hearing-binhe-20261210.wav',
      recordedAt: '2026-12-10T02:20:00.000Z', // 本地时间 2026-12-10 10:20 (+08:00)
      location: '社区活动中心二层听证室',
      keeper: '听证记录员周敏（内部留存，仅记录员可调阅）',
      language: 'zh-CN',
      sampleRateHz: AUDIO_SAMPLE_RATE,
      channels: 1,
      note: '原始录音含三个可辨声标：M1 陈述人第一句、M2 陈述人确认授权的第二句、M3 另一居民接话。公开端只可取得 M2 裁剪片段。',
    },
    segments: [
      {
        id: 'seg-binhe-s1',
        index: 1,
        speaker: '林慧',
        speakerRole: '书面陈述人（居民）',
        text: '我在滨河路三号居住了十二年，最近这两周，夜间施工的噪声越来越大。',
        startSec: 0.0,
        endSec: 2.6,
        marker: { id: 'M1', frequencyHz: MAIN_MARKERS.M1, label: '声标① · 523Hz（第一句）' },
        // 第一句属于书面陈述文字的一部分可公开，但录音未获公开播放授权。
        consent: {
          publicText: true,
          publicAudio: false,
          recorderOriginalAccess: true,
          basis: '林慧在逐句授权书仅确认第二句可公开播放；第一句录音保留给记录员调阅。',
        },
        caption: { start: 0.12, end: 2.45, text: '我在滨河路三号居住了十二年，最近这两周，夜间施工的噪声越来越大。' },
      },
      {
        id: 'seg-binhe-s2',
        index: 2,
        speaker: '林慧',
        speakerRole: '书面陈述人（居民）',
        text: '我确认授权公开播放这第二句：请把夜间高噪声作业截止到每晚十点，并提前一周公示沿线每日施工计划。',
        startSec: 2.9,
        endSec: 5.5,
        marker: { id: 'M2', frequencyHz: MAIN_MARKERS.M2, label: '声标② · 659Hz（确认后的第二句）' },
        consent: {
          publicText: true,
          publicAudio: true,
          recorderOriginalAccess: true,
          basis: '林慧于 2026-12-08 在《书面陈述录音逐句公开授权书》上确认：仅第二句同意公开播放。',
        },
        caption: {
          start: 0.12,
          end: 2.45,
          text: '我确认授权公开播放这第二句：请把夜间高噪声作业截止到每晚十点，并提前一周公示沿线每日施工计划。',
        },
      },
      {
        id: 'seg-binhe-s3',
        index: 3,
        speaker: '赵建国',
        speakerRole: '另一居民（现场接话）',
        text: '我补充一句，工地南侧围挡也应该加装隔声屏，不然我们一号楼照样受影响。',
        startSec: 5.8,
        endSec: 8.4,
        marker: { id: 'M3', frequencyHz: MAIN_MARKERS.M3, label: '声标③ · 784Hz（另一居民接话）' },
        consent: {
          publicText: true,
          publicAudio: false,
          recorderOriginalAccess: true,
          basis: '赵建国明确表示只同意公开其接话文字，不同意播放其录音。',
        },
        caption: { start: 0.12, end: 2.45, text: '我补充一句，工地南侧围挡也应该加装隔声屏，不然我们一号楼照样受影响。' },
      },
    ],
    /** 初始许可事件（播种到 db.json；撤回事件在运行期追加）。 */
    initialEvents: [
      {
        type: 'submitted',
        at: '2026-12-08T09:12:00.000Z',
        label: '书面陈述提交',
        detail: '居民林慧提交书面陈述及现场录音线索。',
      },
      {
        type: 'accepted',
        at: '2026-12-08T09:40:00.000Z',
        label: '陈述已受理',
        detail: '记录员周敏登记受理编号 SL-2026-1210-01，原录音内部留存。',
      },
      {
        type: 'consent-recorded',
        at: '2026-12-08T09:46:00.000Z',
        segmentId: 'seg-binhe-s1',
        label: '第一句：未授权公开播音',
        detail: '林慧仅同意第一句文字随书面陈述公开，录音不公开。',
      },
      {
        type: 'consent-recorded',
        at: '2026-12-08T09:48:00.000Z',
        segmentId: 'seg-binhe-s2',
        label: '第二句：已确认授权公开播放',
        detail: '逐句授权书签字确认，公开端仅生成该句裁剪片段。',
      },
      {
        type: 'consent-recorded',
        at: '2026-12-08T09:52:00.000Z',
        segmentId: 'seg-binhe-s3',
        label: '接话：仅同意公开文字',
        detail: '赵建国不同意播放接话录音，仅文字可公开。',
      },
    ],
  },
  {
    id: 'stmt-garden-written-02',
    agendaId: 'agenda-garden-renovation',
    title: '书面陈述受理单 SL-2026-1209-02 · 花园改造',
    residentName: '陈桂兰（社区花园旁 7 栋）',
    residentRef: 'resident-chen-guilan',
    status: 'accepted',
    submittedAt: '2026-12-09T07:30:00.000Z',
    acceptedAt: '2026-12-09T08:05:00.000Z',
    recorder: '记录员 周敏',
    originalFile: 'hearing-garden-20261208.wav',
    provenance: {
      kind: 'hearing-field-recording',
      sourceTitle: '社区花园改造方案听证 · 居民书面陈述录音（样本二）',
      sourceFile: 'hearing-garden-20261208.wav',
      recordedAt: '2026-12-08T09:00:00.000Z',
      location: '社区服务中心多功能厅',
      keeper: '听证记录员周敏（内部留存）',
      language: 'zh-CN',
      sampleRateHz: AUDIO_SAMPLE_RATE,
      channels: 1,
      note: '两个声段均经陈桂兰逐句授权公开播放，用于验证单句撤回的隔离性。',
    },
    segments: [
      {
        id: 'seg-garden-g1',
        index: 1,
        speaker: '陈桂兰',
        speakerRole: '书面陈述人（居民）',
        text: '花园东侧的两棵老树是夏天唯一的阴凉，改造方案请一定把它们保留下来。',
        startSec: 0.0,
        endSec: 2.6,
        marker: { id: 'G1', frequencyHz: 880.0, label: '声标④ · 880Hz（花园陈述第一句）' },
        consent: {
          publicText: true,
          publicAudio: true,
          recorderOriginalAccess: true,
          basis: '陈桂兰逐句授权：第一句同意公开播放。',
        },
        caption: { start: 0.12, end: 2.45, text: '花园东侧的两棵老树是夏天唯一的阴凉，改造方案请一定把它们保留下来。' },
      },
      {
        id: 'seg-garden-g2',
        index: 2,
        speaker: '陈桂兰',
        speakerRole: '书面陈述人（居民）',
        text: '建议沿步道增设带扶手的靠背座椅，方便行动不便的老人中途休息。',
        startSec: 2.9,
        endSec: 5.5,
        marker: { id: 'G2', frequencyHz: 1046.5, label: '声标⑤ · 1047Hz（花园陈述第二句）' },
        consent: {
          publicText: true,
          publicAudio: true,
          recorderOriginalAccess: true,
          basis: '陈桂兰逐句授权：第二句同意公开播放。',
        },
        caption: { start: 0.12, end: 2.45, text: '建议沿步道增设带扶手的靠背座椅，方便行动不便的老人中途休息。' },
      },
    ],
    initialEvents: [
      {
        type: 'submitted',
        at: '2026-12-09T07:30:00.000Z',
        label: '书面陈述提交',
        detail: '居民陈桂兰提交花园改造书面陈述。',
      },
      {
        type: 'accepted',
        at: '2026-12-09T08:05:00.000Z',
        label: '陈述已受理',
        detail: '记录员周敏登记受理编号 SL-2026-1209-02。',
      },
      {
        type: 'consent-recorded',
        at: '2026-12-09T08:10:00.000Z',
        segmentId: 'seg-garden-g1',
        label: '第一句：已确认授权公开播放',
        detail: '逐句授权书签字确认。',
      },
      {
        type: 'consent-recorded',
        at: '2026-12-09T08:12:00.000Z',
        segmentId: 'seg-garden-g2',
        label: '第二句：已确认授权公开播放',
        detail: '逐句授权书签字确认。',
      },
    ],
  },
];

/** 按 segmentId 查找规范段落（含所属陈述）。 */
export function findFixtureSegment(segmentId) {
  for (const statement of STATEMENT_FIXTURES) {
    const segment = statement.segments.find((s) => s.id === segmentId);
    if (segment) return { statement, segment };
  }
  return null;
}
