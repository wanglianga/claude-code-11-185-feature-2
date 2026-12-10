/**
 * shared/content/glossary.ts
 *
 * 听证公开术语表（共用开放文案，源码获准公开）。
 * 帮助居民理解页面用语，两个公开入口展示同一份术语表。
 */

/** 单条术语。 */
export interface GlossaryTerm {
  readonly term: string;
  readonly english: string;
  readonly definition: string;
}

/** 术语表。 */
export const GLOSSARY_TERMS: readonly GlossaryTerm[] = [
  {
    term: '议项',
    english: 'agenda item',
    definition: '依法需要公开听取居民意见、并由主持人组织听证的事项。议项从发布到答复公示的完整过程都在公开入口可查。',
  },
  {
    term: '听证日',
    english: 'hearing day',
    definition: '实际举行听证的日期。听证日不会安排在公众假期或公告停办日；因故改期并获准后的听证日称为补开听证日。',
  },
  {
    term: '补开听证日',
    english: 'rescheduled hearing day',
    definition: '经居民申请、主持人受理并获准后改期确定的听证日，会在详情页标注并记入获准补开听证日表。',
  },
  {
    term: '意见提交截止日',
    english: 'comment deadline',
    definition: '居民可以就某议项提交意见的最后一天，为听证日前第七个日历日，遇停办日顺延。',
  },
  {
    term: '答复公示截止日',
    english: 'reply publication deadline',
    definition: '主持人完成办理并公示获准答复的最后一天，为听证日后第十个日历日，遇停办日顺延。',
  },
  {
    term: '获准答复',
    english: 'approved reply',
    definition: '主持人作出并获准向全体居民公开的答复，只包含可以公开的内容，在两个公开入口同步公示。',
  },
  {
    term: '获准出处',
    english: 'approved provenance',
    definition: '公开页面实际使用的共用组件源码原文。每一次公开发布只保留一套获准出处，两个入口共用，随公开交付提供。',
  },
  {
    term: '公开交付',
    english: 'public delivery',
    definition: '主持端向公众与社区维护员提供的发布包，包含两个入口的页面文件、一套获准出处和公开诊断材料。',
  },
  {
    term: '公开诊断材料',
    english: 'public diagnostic material',
    definition: '把页面运行时报出的位置信息对应回获准出处的材料，不含内部源码、内部路径或内部行信息。',
  },
  {
    term: '发行号',
    english: 'release number',
    definition: '一次公开发行的编号。同一发行的两个入口发行号相同；改发形成新的发行，发行号递增。',
  },
  {
    term: '改发',
    english: 're-publication',
    definition: '主持人在办理过程中对公开内容进行更新并形成新发行的行为，例如获准新的补开听证日后的重新发布。',
  },
  {
    term: '停办日',
    english: 'suspension day',
    definition: '公告的暂停听证工作日或公众假期。听证不安排在停办日，截止日遇停办日顺延。',
  },
  {
    term: '受理',
    english: 'acceptance',
    definition: '主持人对已收到的意见进行登记并决定进入办理流程的环节。受理后意见状态变为已受理。',
  },
  {
    term: '主持端',
    english: 'hearing host',
    definition: '负责组织听证、办理意见、发布与改发议项内容的一方。主持端内部站点不向公众开放。',
  },
  {
    term: '社区自托管页',
    english: 'community self-hosted page',
    definition: '合作社区在自己站点上托管的议项页面，与官方站来自同一次发布，内容完全一致。',
  },
  {
    term: '离线核对',
    english: 'offline verification',
    definition: '社区维护员仅凭公开交付，在不访问内部站点的情况下，把页面报出的位置信息对应回获准出处的过程。',
  },
  {
    term: '共用组件',
    english: 'shared component',
    definition: '两个公开入口共同使用的页面组件，其源码已获准公开并随获准出处提供。同一共用组件在不同入口的页面脚本中可能处于不同生成位置。',
  },
  {
    term: '生成位置',
    english: 'generated position',
    definition: '页面脚本文件中的行列位置。浏览器报告异常时使用生成位置；离线核对时借助公开诊断材料把生成位置对应回获准出处中的原始语句。',
  },
  {
    term: '内部维护员',
    english: 'internal maintainer',
    definition: '主持端负责排查问题的技术人员。内部维护员使用私有资料查看完整内部信息，私有资料不随公开交付提供。',
  },
  {
    term: '社区维护员',
    english: 'community maintainer',
    definition: '合作社区负责维护自托管页的技术人员。社区维护员只使用公开交付中的获准出处与公开诊断材料进行离线核对。',
  },
];

/** 术语表页首说明。 */
export const GLOSSARY_INTRO =
  '本术语表解释公开页面中的常用用语。术语表与公开章程、参与指南一样，属于获准公开内容，两个公开入口展示同一份。';
