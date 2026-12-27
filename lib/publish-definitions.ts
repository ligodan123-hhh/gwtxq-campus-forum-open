export type PublishType =
  | "daily"
  | "circle"
  | "market"
  | "errand"
  | "skills"
  | "buddy"
  | "lost"
  | "treehole"
  | "create-circle";

export type PublishTypeDefinition = {
  type: PublishType;
  label: string;
  group: "分享动态" | "求助互助" | "闲置与服务" | "匿名表达" | "圈子内容";
  hint: string;
  purpose: string;
  titleLabel: string;
  titlePlaceholder: string;
  bodyLabel: string;
  bodyPlaceholder: string;
  bodyGuide: string;
  riskTip?: string;
  success: string;
  destinationHref: string;
  destinationName: string;
  required: string[];
};

export const PUBLISH_DEFINITIONS: Record<PublishType, PublishTypeDefinition> = {
  daily: {
    type: "daily",
    label: "发日常",
    group: "分享动态",
    hint: "记录校园里的此刻",
    purpose: "分享一件值得聊聊的小事、一个发现，或者向同学提个问题。",
    titleLabel: "标题",
    titlePlaceholder: "例如：今天图书馆三楼终于有空位了",
    bodyLabel: "正文",
    bodyPlaceholder: "发生了什么？你有什么感受，或者想听听大家怎么想？",
    bodyGuide: "把时间、地点和你最想说的一点写清楚，更容易收到回应。",
    success: "已发布到同学圈大厅，也会显示在你的个人主页。",
    destinationHref: "/",
    destinationName: "同学圈大厅",
    required: ["标题或正文"],
  },
  circle: {
    type: "circle",
    label: "圈子内容",
    group: "圈子内容",
    hint: "和圈内同学继续话题",
    purpose: "发布与圈子主题长期相关的经验、讨论、资料或活动记录。",
    titleLabel: "标题",
    titlePlaceholder: "例如：本周口语练习主题和时间安排",
    bodyLabel: "正文",
    bodyPlaceholder: "说明这条内容和圈子主题的关系，以及希望大家怎样参与。",
    bodyGuide: "主题越聚焦，越容易让真正感兴趣的圈友加入讨论。",
    success: "已发布到所选圈子，也会同步到大厅和个人主页。",
    destinationHref: "/circles",
    destinationName: "所选圈子",
    required: ["圈子", "标题或正文"],
  },
  market: {
    type: "market",
    label: "发布闲置",
    group: "闲置与服务",
    hint: "让闲置在校内继续使用",
    purpose: "说明物品真实状态和期望价格，让同学先了解清楚再私聊。",
    titleLabel: "商品名称",
    titlePlaceholder: "例如：高等数学教材第七版（九成新）",
    bodyLabel: "商品描述",
    bodyPlaceholder: "写明版本、购买时间、使用痕迹、笔记情况和已知瑕疵。",
    bodyGuide: "如实说明瑕疵并上传实拍图，通常更容易收到有效咨询。",
    riskTip: "平台只提供信息与私聊入口，不收款、不担保；建议在校内公共区域当面确认。",
    success: "已发布到二手市场，同学可查看详情并通过私聊联系你。",
    destinationHref: "/circles/market",
    destinationName: "二手市场",
    required: ["商品名称", "商品描述", "价格"],
  },
  errand: {
    type: "errand",
    label: "发布即时互助",
    group: "求助互助",
    hint: "把即时需求交代清楚",
    purpose: "发布带伞、临时借用、取送物品等校内即时互助需求。",
    titleLabel: "任务标题",
    titlePlaceholder: "例如：有没有同学可以帮我带把伞到二教",
    bodyLabel: "任务说明",
    bodyPlaceholder: "用一句话说明需要怎样的帮助，以及对方需要提前知道的事项。",
    bodyGuide: "选择互助类别、校园地点和响应时效后，再补充必要说明即可快速发布。",
    riskTip: "回报仅作双方沟通参考，平台不处理付款，也不提供任务担保。",
    success: "已发布到校园即时互助；有人响应后，可在任务中心接受或拒绝。",
    destinationHref: "/circles/errand",
    destinationName: "校园即时互助",
    required: ["任务标题或说明", "校园地点", "响应时效"],
  },
  skills: {
    type: "skills",
    label: "技能服务",
    group: "闲置与服务",
    hint: "把你能提供的帮助说具体",
    purpose: "分享可提供的技能、经验或陪练服务，由双方私聊确认安排。",
    titleLabel: "服务标题",
    titlePlaceholder: "例如：英语口语陪练，适合四级备考",
    bodyLabel: "服务说明",
    bodyPlaceholder: "说明服务内容、适合对象、进行方式、时长，以及你擅长的部分。",
    bodyGuide: "不要夸大能力；给出一个具体示例，比只写“可接单”更有说服力。",
    riskTip: "预约和回报由双方自行沟通，平台不提供支付或服务质量担保。",
    success: "已发布到同校技能服务，同学可以查看并向你发起咨询。",
    destinationHref: "/circles/skills",
    destinationName: "同校技能服务",
    required: ["服务标题或说明", "服务方式", "可约时间"],
  },
  buddy: {
    type: "buddy",
    label: "寻找搭子",
    group: "求助互助",
    hint: "约一次具体而轻松的同行",
    purpose: "发起吃饭、自习、运动、活动或游戏组队，先说清时间和安排。",
    titleLabel: "活动标题",
    titlePlaceholder: "例如：周五晚一起去操场慢跑 5 公里",
    bodyLabel: "活动说明",
    bodyPlaceholder: "介绍活动内容、节奏、预计时长，以及希望同行者提前知道的事情。",
    bodyGuide: "时间、地点、人数和偏好越明确，越容易遇到合适的同行者。",
    riskTip: "首次见面建议选择校内公共区域，不要在公开内容里留下手机号或宿舍号。",
    success: "已发布到寻找搭子；同学申请后，由你接受并进入本次小队聊天。",
    destinationHref: "/circles/buddy",
    destinationName: "寻找搭子",
    required: ["活动标题或说明", "时间", "地点", "人数"],
  },
  lost: {
    type: "lost",
    label: "失物招领",
    group: "求助互助",
    hint: "寻找物品或失主",
    purpose: "发布丢失或拾到信息，用可核对的特征帮助双方安全确认。",
    titleLabel: "物品名称",
    titlePlaceholder: "例如：黑色折叠伞 / 蓝色校园卡套",
    bodyLabel: "物品特征",
    bodyPlaceholder: "写明颜色、品牌、外观和特殊标记；关键核验信息可保留到私聊确认。",
    bodyGuide: "证件和卡片图片必须遮住姓名、完整编号、二维码等敏感信息。",
    riskTip: "不要公开手机号、宿舍号或完整证件信息，建议通过站内私信核对。",
    success: "已发布到失物招领互助，同学可以通过私信提供线索或核对认领。",
    destinationHref: "/circles/lost-found",
    destinationName: "失物招领互助",
    required: ["物品名称", "物品特征", "地点", "时间"],
  },
  treehole: {
    type: "treehole",
    label: "匿名树洞",
    group: "匿名表达",
    hint: "匿名说出此刻的心情",
    purpose: "在不公开身份的情况下表达感受、寻求理解或听听同学的建议。",
    titleLabel: "",
    titlePlaceholder: "",
    bodyLabel: "想说的话",
    bodyPlaceholder: "慢慢写，不必把事情说得很完整。你希望被倾听，还是想听建议？",
    bodyGuide: "内容会匿名展示，但仍需遵守社区规则；遇到紧急危险请优先联系可信赖的人或专业机构。",
    riskTip: "请不要公开可识别自己或他人的姓名、联系方式、住址和证件信息。",
    success: "已匿名发布到树洞，其他同学看不到你的公开身份和佩戴徽章。",
    destinationHref: "/circles/treehole",
    destinationName: "树洞与吐槽",
    required: ["树洞内容"],
  },
  "create-circle": {
    type: "create-circle",
    label: "创建长期圈子",
    group: "圈子内容",
    hint: "围绕长期主题聚集同学",
    purpose: "适合学习、语言、专业、兴趣、游戏或社团等可持续讨论的主题。",
    titleLabel: "圈子名称",
    titlePlaceholder: "例如：英语口语练习圈",
    bodyLabel: "圈子介绍",
    bodyPlaceholder: "说明长期主题、适合哪些同学，以及大家加入后可以做什么。",
    bodyGuide: "二手、即时互助、技能、搭子、失物和树洞已有官方入口，请直接发布对应内容。",
    riskTip: "创建后会立即公开；名称和主题不能与现有圈子或官方功能重复，违规圈子仍可被治理处置。",
    success: "圈子已创建并公开，可以在圈子页面邀请同学加入或进入管理入口。",
    destinationHref: "/circles",
    destinationName: "圈子广场",
    required: ["圈子名称", "圈子介绍", "分类"],
  },
};

export const PUBLISH_GROUP_ORDER: PublishTypeDefinition["group"][] = [
  "分享动态",
  "求助互助",
  "闲置与服务",
  "匿名表达",
  "圈子内容",
];

export const CONTENT_PUBLISH_TYPES = (
  Object.keys(PUBLISH_DEFINITIONS) as PublishType[]
).filter((type) => type !== "create-circle");

export function publishDefinition(type: PublishType) {
  return PUBLISH_DEFINITIONS[type];
}
