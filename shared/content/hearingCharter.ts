/**
 * shared/content/hearingCharter.ts
 *
 * 听证公开章程（共用开放文案，源码获准公开）。
 * 章程全文在两个公开入口的“公开章程”区块展示，内容一致。
 */

/** 章程条文结构。 */
export interface CharterArticle {
  readonly no: string;
  readonly title: string;
  readonly clauses: readonly string[];
}

/** 听证公开章程（中文正文）。 */
export const HEARING_CHARTER: readonly CharterArticle[] = [
  {
    no: '第一条',
    title: '发布与入口',
    clauses: [
      '听证主持端负责组织听证并统一发布议项内容。每一次发布形成一次发行，发行内容同步到达官方站与合作社区自托管页；同一发行的两个入口使用相同的发行号与相同的页面脚本文件名。',
      '居民可以任选入口浏览议项、提交意见、查阅获准答复。两个入口展示的内容完全一致，任一入口的展示差异都应当视为异常并反馈。',
      '主持端内部站点仅供主持人与内部维护员使用，不向公众开放；公开入口不包含内部站点的任何内容。',
    ],
  },
  {
    no: '第二条',
    title: '公开内容',
    clauses: [
      '下列内容向全体居民公开：议项标题、摘要、听证地点、听证日期、意见提交截止日、答复公示截止日、获准答复、公开听证日历、获准补开听证日表、参与指南与公开章程。',
      '公开内容以获准出处为准。获准出处是公开页面实际使用的共用组件源码原文，每一次公开发布只保留一套，两个入口共用。',
      '内部审核逻辑、内部工作路径及其行信息不属于公开内容，不以任何形式随公开交付提供。',
    ],
  },
  {
    no: '第三条',
    title: '意见与申请',
    clauses: [
      '居民有权就任何进行中的议项提交意见。意见应当围绕议项本身，字数与称呼要求以页面提示为准。',
      '居民就听证日期、场地无障碍、材料公开范围等事项提出的调整请求视为申请，与意见使用同一入口提交，由主持人分别登记。',
      '意见登记后依次处于已收到、已受理、已答复三种状态，状态变化在议项页公开可查。',
    ],
  },
  {
    no: '第四条',
    title: '受理与答复',
    clauses: [
      '主持人对已收到的意见逐条登记并决定是否受理；决定受理的，进入办理流程；不予受理的，主持人记录理由，但不向公众公开。',
      '主持人对已受理的意见作出答复。答复经获准后在答复公示截止日前同步公示于两个公开入口。',
      '获准答复只包含可以公开的内容。涉及个人隐私、内部工作信息或依法不予公开的内容，不进入获准答复。',
    ],
  },
  {
    no: '第五条',
    title: '改发',
    clauses: [
      '办理过程中出现下列情形之一的，主持人可以改发：获准新的补开听证日；获准答复需要补充公示；公开文案需要修订。',
      '改发形成新的发行，两个公开入口同步更新，发行号相应递增。改发前的发行内容按规定留存，供离线核对历史记录时使用。',
      '改发不改变已公示获准答复的效力；确需更正的，以新的获准答复为准并注明更正关系。',
    ],
  },
  {
    no: '第六条',
    title: '离线核对',
    clauses: [
      '社区维护员拿到公开交付后，可以离线核对公开组件的原始语句。核对过程不访问主持端内部站点。',
      '公开交付附带的公开诊断材料用于把页面运行时报出的位置信息对应回获准出处。公开诊断材料以解包后的实际交付字节计量，重复文件分别计入。',
      '核对结果存在疑问的，社区维护员向主持端反馈；内部维护员使用私有资料排查，并在必要时通过改发解决。',
    ],
  },
  {
    no: '第七条',
    title: '附则',
    clauses: [
      '本章程由听证主持端负责解释，修订后随下一次发布同步公示。',
      '本章程自首次发布之日起施行。',
    ],
  },
];

/** 听证公开章程（English summary）。 */
export const HEARING_CHARTER_EN: readonly CharterArticle[] = [
  {
    no: 'Article 1',
    title: 'Publication and entries',
    clauses: [
      'The hearing host organises hearings and publishes agenda items uniformly. Each publication forms a release whose content reaches the official site and the partner community self-hosted page at the same time; both entries of one release share the same release number and the same script file names.',
      'Residents may use either entry to browse agenda items, submit comments and read approved replies. The two entries always show identical content; any difference should be reported as an anomaly.',
      'The internal host site is reserved for moderators and internal maintainers and is not open to the public; no internal content appears on the public entries.',
    ],
  },
  {
    no: 'Article 2',
    title: 'Public content',
    clauses: [
      'The following content is public: agenda titles, summaries, venues, hearing dates, comment deadlines, reply publication deadlines, approved replies, the public hearing calendar, the approved rescheduled hearing days, the participation guidelines and this charter.',
      'Public content is defined by the approved provenance: the original source of the shared components that the public pages actually run. Each public release keeps exactly one set of approved provenance, shared by both entries.',
      'Internal review logic, internal working paths and their line information are not public content and are never shipped with the public delivery.',
    ],
  },
  {
    no: 'Article 3',
    title: 'Comments and applications',
    clauses: [
      'Residents may comment on any open agenda item. Comments should stay on topic and follow the length and nickname rules shown on the page.',
      'A request to adjust the hearing date, venue accessibility or disclosure scope counts as an application. Applications share the comment form and are registered separately by the moderator.',
      'A comment moves through the states received, accepted and replied; every state change is visible on the agenda page.',
    ],
  },
  {
    no: 'Article 4',
    title: 'Acceptance and replies',
    clauses: [
      'The moderator registers every received comment and decides whether to accept it. Accepted comments enter the reply process; reasons for not accepting are recorded but not published.',
      'The moderator replies to accepted comments. Approved replies are published on both public entries before the reply publication deadline.',
      'An approved reply contains publishable content only. Private data and internal working information never enter an approved reply.',
    ],
  },
  {
    no: 'Article 5',
    title: 'Re-publication',
    clauses: [
      'The moderator may re-publish when a new rescheduled hearing day is approved, when an approved reply needs a supplement, or when public copy needs revision.',
      'A re-publication forms a new release; both public entries update together and the release number increases. Previous releases are retained so that historical records can be verified offline.',
      'Re-publication does not change the effect of already published approved replies; a correction is made by a new approved reply that notes the correction.',
    ],
  },
  {
    no: 'Article 6',
    title: 'Offline verification',
    clauses: [
      'A community maintainer who has received the public delivery may verify the original statements of the public components offline, without contacting the internal host site.',
      'The public diagnostic material shipped with the public delivery maps runtime positions back to the approved provenance. It is measured by actual delivered bytes after unpacking, with duplicate files counted separately.',
      'Questions about a verification result are reported to the hearing host; internal maintainers investigate with private material and, when necessary, resolve the issue by re-publication.',
    ],
  },
  {
    no: 'Article 7',
    title: 'Supplementary provisions',
    clauses: [
      'The hearing host is responsible for interpreting this charter; revisions are published with the next release.',
      'This charter takes effect on the day of the first publication.',
    ],
  },
];
