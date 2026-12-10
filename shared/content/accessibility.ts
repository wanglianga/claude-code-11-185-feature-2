/**
 * shared/content/accessibility.ts
 *
 * 无障碍与参与便利说明（共用开放文案，源码获准公开）。
 * 两个公开入口的“参与便利”区块展示同一份内容。
 */

/** 参与便利说明的条目。 */
export interface AccessibilityNote {
  readonly id: string;
  readonly heading: string;
  readonly body: string;
}

/** 参与便利说明条目。 */
export const ACCESSIBILITY_NOTES: readonly AccessibilityNote[] = [
  {
    id: 'venue',
    heading: '听证场地',
    body:
      '听证场地均设有无障碍通道与席位。需要手语翻译、助听设备或其他便利安排的居民，' +
      '可以在提交意见时一并说明，主持人会作为申请受理并在听证前答复。',
  },
  {
    id: 'language',
    heading: '语言选择',
    body:
      '官方站默认中文展示；社区自托管页可按社区习惯切换简体中文、繁体中文或英文。' +
      '语言切换只影响界面展示，议项内容、听证日期与获准答复在两个入口、各种语言下完全一致。',
  },
  {
    id: 'online',
    heading: '线上参与',
    body:
      '无法到场的居民可以在意见提交截止日前通过任一公开入口提交书面意见，' +
      '书面意见与现场发言同等登记、同等办理。',
  },
  {
    id: 'assistance',
    heading: '填写协助',
    body:
      '社区服务站为不熟悉线上操作的居民提供填写协助。协助人员只帮助录入，' +
      '不代居民表达意见；意见内容以居民本人意思为准。',
  },
  {
    id: 'print',
    heading: '纸质材料',
    body:
      '听证公告与议项摘要在社区公告栏张贴纸质版。纸质版与线上内容出自同一次发布；' +
      '如发现不一致，以线上当前发行的内容为准，并欢迎居民反馈。',
  },
  {
    id: 'children',
    heading: '随行安排',
    body:
      '听证场地设有家属等候区。带未成年子女同行的居民可以提前在意见中说明，' +
      '主持人会作为申请受理并尽量安排。',
  },
  {
    id: 'records',
    heading: '记录获取',
    body:
      '听证结束后，获准公开的听证记录摘要在议项页公示。居民需要纸质摘要的，' +
      '可以在社区服务站登记领取；摘要内容以线上公示为准。',
  },
];

/** 参与便利说明页首语。 */
export const ACCESSIBILITY_INTRO =
  '为方便每一位居民参与听证，主持端提供以下便利安排。本说明属于获准公开文案，两个公开入口展示同一份。';
