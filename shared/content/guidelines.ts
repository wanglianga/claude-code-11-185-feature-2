/**
 * shared/content/guidelines.ts
 *
 * 听证参与指南与答复公示规则（共用开放文案，源码获准公开）。
 *
 * 本文件是面向公众的说明文案，官方站与合作社区自托管页展示
 * 完全一致的内容。文案以字符串常量形式随“获准出处”一起进入
 * 公开交付，社区维护员离线核对时看到的就是本文件原文。
 */

/** 参与指南的章节结构。 */
export interface GuidelineSection {
  readonly id: string;
  readonly title: string;
  readonly paragraphs: readonly string[];
}

/** 听证参与指南（中文正文）。 */
export const PARTICIPATION_GUIDELINES: readonly GuidelineSection[] = [
  {
    id: 'scope',
    title: '一、适用范围',
    paragraphs: [
      '本指南适用于由听证主持端统一发布、并在官方站与合作社区自托管页同步展示的各类听证议项。无论居民从哪一个入口进入页面，看到的议项内容、听证日期、意见提交方式和获准答复都完全相同；两个入口使用同一份获准公开的组件与文案，仅在站点外观和入口标识上有所区别。',
      '本指南所称“议项”，是指依法需要公开听取居民意见、并由主办单位提请主持人组织听证的事项，包括但不限于噪声施工时段调整、公共收费方案调整、公共空间改造方案等与社区居民切身利益相关的事项。',
      '本指南所称“获准答复”，是指主持人对居民意见作出、并依照公示规则获准向全体居民公开的答复。未获准公开的内容不会出现在任何公开入口中。',
    ],
  },
  {
    id: 'view',
    title: '二、查看议项',
    paragraphs: [
      '居民可以在议项列表页查看全部进行中的议项。列表展示议项标题、听证日期和已获准公开的答复数量；个别议项的听证日期如尚在协调，列表会显示“日期待定”，不影响其他议项的正常查看。',
      '点击任一议项可进入详情页。详情页展示议项摘要、听证地点、听证日期、意见提交截止日、答复公示截止日，以及全部获准答复。听证日期如为补开日，页面会明确标注“补开听证日”，表示该日期是经居民申请、主持人受理并获准后改期确定的。',
      '听证日期的计算遵循公开的听证日历：听证一律避开公众假期和公告的停办工作日；意见提交截止日为听证日前第七个日历日，如遇停办日则顺延；答复公示截止日为听证日后第十个日历日，同样顺延。听证日历全文随公开交付一并提供，居民可以离线核对。',
    ],
  },
  {
    id: 'submit',
    title: '三、提交意见与申请',
    paragraphs: [
      '居民可以在议项详情页提交意见。意见内容不少于十个字、不超过两千字；称呼不少于两个字。联系方式为选填项，仅在主持人需要核实情况时使用，不会向其他居民公开。',
      '居民就听证日期、场地无障碍、材料公开范围等事项提出的调整请求，视为申请。申请与意见使用同一个提交入口，主持人在受理时会分别登记。',
      '提交成功后，页面会提示意见已收到。此时意见状态为“已收到”；主持人受理后状态变为“已受理”；主持人作出答复并获准公开后状态变为“已答复”。居民可以在议项页查看办理进度。',
      '请勿在意见中填写他人隐私信息、与议项无关的商业推广内容或任何依法不得公开的内容。包含此类内容的意见可能无法进入答复流程。',
    ],
  },
  {
    id: 'reply',
    title: '四、答复与公示',
    paragraphs: [
      '主持人对已受理的意见逐条办理并作出答复。答复经获准后，在官方站与合作社区自托管页同步公示，两个入口展示的获准答复完全一致。',
      '获准答复只包含可以公开的内容：对意见的处理结论、采纳或不采纳的理由、以及涉及公共利益的安排。涉及个人隐私、内部工作信息或依法不予公开的内容，不会出现在获准答复中。',
      '居民对答复仍有疑问的，可以就同一议项再次提交意见。再次提交的意见按照同样的流程受理和答复。',
    ],
  },
  {
    id: 'community',
    title: '五、社区自托管页说明',
    paragraphs: [
      '合作社区可以在自己的站点上自托管议项页面。自托管页与官方站使用同一次发布的内容：发行号相同、页面脚本文件名相同、议项数据相同，居民在任一入口看到的信息完全一致。',
      '自托管页仅包含获准公开的内容。社区维护员在核对页面行为时，应当使用公开交付中随附的获准出处与公开诊断材料，不需要也不应当访问主持端内部站点。',
      '社区维护员如发现页面展示异常，可以把公开诊断材料记录的信息反馈给主持端；主持端内部维护员会结合内部资料进一步排查。',
    ],
  },
  {
    id: 'offline',
    title: '六、离线核对说明',
    paragraphs: [
      '每一次公开发布都会附带一套获准出处：即公开页面实际使用的共用组件源码原文。获准出处只有一套，两个公开入口共用，社区维护员拿到公开交付后即可离线核对公开组件的原始语句。',
      '公开交付同时附带公开诊断材料，用于把页面运行时报出的位置信息对应回获准出处中的原始语句。公开诊断材料不含任何内部源码、内部路径或内部行信息。',
      '离线核对的全部过程不访问任何内部站点；核对结果如有疑问，可按上一节所述渠道反馈。',
    ],
  },
];

/** 听证参与指南（English summary，供社区页切换展示）。 */
export const PARTICIPATION_GUIDELINES_EN: readonly GuidelineSection[] = [
  {
    id: 'scope',
    title: '1. Scope',
    paragraphs: [
      'These guidelines apply to every hearing agenda item published by the hearing host and mirrored on the official site and the partner community self-hosted page. Both entries render the same approved components and the same approved copy, so residents always see identical agenda content, hearing dates, comment channels and approved replies regardless of which entry they use.',
      'An “agenda item” is a matter that, by rule, must be opened for public comment before a decision is made, such as night-time construction schedules, public fee adjustments, or community space renovations.',
      'An “approved reply” is a reply made by the moderator that has been approved for publication. Content that has not been approved never appears on either public entry.',
    ],
  },
  {
    id: 'view',
    title: '2. Browsing agenda items',
    paragraphs: [
      'The agenda list shows every open item with its title, hearing date and the number of approved replies. If the hearing date of an item is still being coordinated, the list shows “date to be announced” for that item only; every other item renders normally.',
      'The detail page shows the summary, venue, hearing date, comment deadline, reply publication deadline and all approved replies. A hearing day that was rescheduled after an approved resident request is clearly marked as a rescheduled hearing day.',
      'Hearing dates follow the public hearing calendar: hearings never fall on public holidays or announced suspension days. The comment deadline is the seventh calendar day before the hearing, and the reply publication deadline is the tenth calendar day after it; both roll forward when they land on a suspension day. The full calendar ships with the public delivery so residents can verify it offline.',
    ],
  },
  {
    id: 'submit',
    title: '3. Submitting comments and requests',
    paragraphs: [
      'Residents submit comments on the agenda detail page. A comment is at least ten and at most two thousand characters; a nickname of at least two characters is required. Contact details are optional, are used only when the moderator needs to verify facts, and are never shown to other residents.',
      'A request to adjust the hearing date, the venue accessibility, or the disclosure scope counts as an application. Applications and comments share the same submission form and are registered separately when accepted.',
      'After submission, the comment is marked as received, then accepted once the moderator takes it up, and finally replied once an approved reply is published. Progress is visible on the agenda page.',
      'Do not include other people’s private data, unrelated advertising, or any content that must not be published. Such comments may not enter the reply process.',
    ],
  },
  {
    id: 'reply',
    title: '4. Replies and publication',
    paragraphs: [
      'The moderator processes every accepted comment and publishes approved replies. Approved replies appear on the official site and the community self-hosted page at the same time with identical content.',
      'An approved reply contains only publishable content: the conclusion, the reasons for adopting or not adopting the comment, and arrangements that affect the public interest. Private data and internal working information never appear in an approved reply.',
      'Residents who still have questions may submit another comment on the same item; it follows the same acceptance and reply process.',
    ],
  },
  {
    id: 'community',
    title: '5. Notes for community self-hosting',
    paragraphs: [
      'A partner community may self-host the agenda page on its own site. The self-hosted page and the official site come from the same release: the same release number, the same script file names and the same agenda data, so residents see identical information on both entries.',
      'The self-hosted page contains approved public content only. When checking page behaviour, community maintainers should use the approved provenance and the public diagnostic material shipped with the public delivery; they neither need to nor should access the internal host site.',
      'If the page misbehaves, community maintainers can report what the public diagnostic material records; internal maintainers will investigate further with internal material.',
    ],
  },
  {
    id: 'offline',
    title: '6. Offline verification',
    paragraphs: [
      'Every public release ships with exactly one set of approved provenance: the original source of the shared components that the public pages actually run. Both public entries share this single set, so a community maintainer can locate the original statements of the public components offline.',
      'The public delivery also ships public diagnostic material that maps runtime positions back to the original statements in the approved provenance. The public diagnostic material contains no internal source code, no internal paths and no internal line information.',
      'Offline verification never contacts any internal site. Questions about a verification result can be reported through the channel described above.',
    ],
  },
];

/** 答复公示规则要点（列表页脚展示）。 */
export const PUBLICATION_RULES: readonly string[] = [
  '获准答复在两个公开入口同步公示，内容完全一致。',
  '获准答复不含个人隐私与内部工作信息。',
  '听证日期计算遵循公开的听证日历，居民可离线核对。',
  '补开听证日经居民申请、主持人受理并获准后确定。',
  '公开交付只保留一套获准出处，两个入口共用。',
];
