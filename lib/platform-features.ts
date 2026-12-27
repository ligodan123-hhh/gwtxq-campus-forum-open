export const PLATFORM_FEATURE_KEYS = [
  "adminConsole",
  "managementMode",
  "chatRealtime",
  "messageRequests",
  "chatAttachments",
  "missions",
  "badgeRewards",
  "personalPremium",
  "subscriptionMarks",
  "paidPromotion",
  "ads",
  "selfServeAds",
  "realPayment",
  "externalNotifications",
  "homeBanner",
  "homeQuickEntry",
  "homeCompactMode",
  "homeDefaultLatest",
  "bottomNavCompact",
  "circleCreation",
  "idleMarketplace",
  "skillService",
  "campusHelp",
  "buddy",
  "anonymous",
  "aiDisclosureUi",
] as const;

export type PlatformFeatureKey = (typeof PLATFORM_FEATURE_KEYS)[number];
export type PlatformFeatureRisk = "low" | "medium" | "high";
export type PlatformFeatureRolloutStatus = "OFF" | "BETA" | "PUBLIC";

export type PlatformFeatureDefinition = {
  key: PlatformFeatureKey;
  label: string;
  description: string;
  defaultEnabled: boolean;
  defaultRolloutStatus?: PlatformFeatureRolloutStatus;
  riskLevel: PlatformFeatureRisk;
};

export type PlatformFeatureFlagViewModel = PlatformFeatureDefinition & {
  enabled: boolean;
  rolloutStatus: PlatformFeatureRolloutStatus;
  updatedAt: string | null;
  updatedBy: string | null;
  lastReason: string;
};

export type PlatformFeatureGroup =
  | "structure"
  | "product"
  | "commerce"
  | "operations";

export const PLATFORM_FEATURE_GROUPS: Array<{
  id: PlatformFeatureGroup;
  label: string;
  description: string;
  keys: PlatformFeatureKey[];
}> = [
  {
    id: "product",
    label: "产品能力",
    description:
      "控制普通用户能否看到并使用核心发布能力。测试中只允许受控直达，关闭后服务端也会拒绝新建。",
    keys: [
      "circleCreation",
      "idleMarketplace",
      "skillService",
      "campusHelp",
      "buddy",
      "anonymous",
      "aiDisclosureUi",
    ],
  },
  {
    id: "structure",
    label: "页面结构",
    description:
      "控制首页与全局布局的可见模块和默认形态。修改会立即影响所有访客的浏览体验，请谨慎操作。",
    keys: [
      "homeBanner",
      "homeQuickEntry",
      "homeCompactMode",
      "homeDefaultLatest",
      "bottomNavCompact",
    ],
  },
  {
    id: "commerce",
    label: "商业化",
    description:
      "会员、推广与广告等商业化能力。真实支付默认关闭，开启前必须确认合规与 Provider 接入。",
    keys: [
      "personalPremium",
      "subscriptionMarks",
      "paidPromotion",
      "ads",
      "selfServeAds",
      "realPayment",
    ],
  },
  {
    id: "operations",
    label: "运营基础",
    description:
      "日常运营所需的基础能力。变更仍会写入审计日志，便于追溯。",
    keys: [
      "adminConsole",
      "managementMode",
      "missions",
      "badgeRewards",
      "messageRequests",
      "chatAttachments",
      "chatRealtime",
      "externalNotifications",
    ],
  },
];

export const PLATFORM_FEATURE_DEFINITIONS: PlatformFeatureDefinition[] = [
  {
    key: "adminConsole",
    label: "平台后台",
    description: "允许具备作用域权限的工作人员进入治理后台。",
    defaultEnabled: true,
    riskLevel: "medium",
  },
  {
    key: "managementMode",
    label: "圈子管理工作台",
    description: "允许圈主和圈管理员进入所属资源范围；平台后台使用独立员工会话。",
    defaultEnabled: true,
    riskLevel: "medium",
  },
  {
    key: "chatRealtime",
    label: "聊天实时通道",
    description: "未来启用 SSE 或 WebSocket；当前仍使用可靠轮询降级。",
    defaultEnabled: false,
    riskLevel: "medium",
  },
  {
    key: "messageRequests",
    label: "陌生人消息请求",
    description: "陌生人私信先进入请求状态，接受后才能继续交流。",
    defaultEnabled: true,
    riskLevel: "low",
  },
  {
    key: "chatAttachments",
    label: "聊天安全附件",
    description: "允许经过类型、大小和归属校验的图片附件。",
    defaultEnabled: true,
    riskLevel: "medium",
  },
  {
    key: "missions",
    label: "成长任务",
    description: "根据可信成长事件计算一次性与每周任务。",
    defaultEnabled: true,
    riskLevel: "low",
  },
  {
    key: "badgeRewards",
    label: "任务奖励记录",
    description: "任务完成后发放可撤销、可审计的非敏感奖励记录。",
    defaultEnabled: true,
    riskLevel: "low",
  },
  {
    key: "personalPremium",
    label: "个人会员",
    description: "个人外观与便利性权益；不包含认证、信用或管理权限。",
    defaultEnabled: false,
    riskLevel: "high",
  },
  {
    key: "subscriptionMarks",
    label: "订阅标识",
    description: "明确标注会员或 Pro，不得伪装成真实校园认证。",
    defaultEnabled: false,
    riskLevel: "high",
  },
  {
    key: "paidPromotion",
    label: "付费内容推广",
    description: "推广与自然推荐分离，必须显示推广标识并经过审核。",
    defaultEnabled: false,
    riskLevel: "high",
  },
  {
    key: "ads",
    label: "广告展示",
    description: "允许展示经过审核且有频控的赞助内容。",
    defaultEnabled: false,
    riskLevel: "high",
  },
  {
    key: "selfServeAds",
    label: "自助广告投放",
    description: "允许广告主自助提交预算和素材；初期保持关闭。",
    defaultEnabled: false,
    riskLevel: "high",
  },
  {
    key: "realPayment",
    label: "真实支付",
    description: "接入真实支付 Provider 后才能启用；当前保持关闭。",
    defaultEnabled: false,
    riskLevel: "high",
  },
  {
    key: "externalNotifications",
    label: "外部通知",
    description: "邮件、短信或推送 Provider；未配置时不得伪造发送成功。",
    defaultEnabled: false,
    riskLevel: "high",
  },
  {
    key: "homeBanner",
    label: "首页顶部 Banner",
    description:
      "在首页 Feed 顶部展示运营 Banner，用于活动通知、引导或话题入口。关闭时首页更聚焦内容流。",
    defaultEnabled: true,
    riskLevel: "low",
  },
  {
    key: "homeQuickEntry",
    label: "首页功能圈快捷入口",
    description:
      "在首页展示二手、跑腿、搭子、技能、失物等功能圈快捷入口。关闭后用户仍可从圈子中心进入。",
    defaultEnabled: true,
    riskLevel: "low",
  },
  {
    key: "homeCompactMode",
    label: "首页紧凑模式",
    description:
      "压缩首页 Feed 卡片的间距与摘要行数，让单屏可见更多内容。关闭则使用呼吸感更强的标准布局。",
    defaultEnabled: false,
    riskLevel: "low",
  },
  {
    key: "homeDefaultLatest",
    label: "首页默认进入「最新」",
    description:
      "开启后访客首次进入首页默认显示「最新」Feed；关闭则默认进入「推荐」。仅影响未登录或新会话的初始 Tab。",
    defaultEnabled: false,
    riskLevel: "low",
  },
  {
    key: "bottomNavCompact",
    label: "底部导航精简",
    description:
      "使用更紧凑的底部导航样式（隐藏次级标签，仅保留图标加核心文字）。关闭则保留完整文字描述。",
    defaultEnabled: false,
    riskLevel: "low",
  },
  {
    key: "circleCreation",
    label: "创建长期圈子",
    description: "控制符合成长与校园认证条件的用户能否发起新圈子。",
    defaultEnabled: true,
    defaultRolloutStatus: "PUBLIC",
    riskLevel: "medium",
  },
  {
    key: "idleMarketplace",
    label: "闲置市场",
    description: "控制闲置物品发布入口与新内容写入，不涉及平台支付或担保。",
    defaultEnabled: true,
    defaultRolloutStatus: "PUBLIC",
    riskLevel: "medium",
  },
  {
    key: "skillService",
    label: "技能服务",
    description: "控制技能服务发布入口与新内容写入，交易仍由双方自行沟通。",
    defaultEnabled: true,
    defaultRolloutStatus: "PUBLIC",
    riskLevel: "medium",
  },
  {
    key: "campusHelp",
    label: "校园即时互助",
    description: "控制即时互助发布入口与新需求写入。",
    defaultEnabled: true,
    defaultRolloutStatus: "PUBLIC",
    riskLevel: "medium",
  },
  {
    key: "buddy",
    label: "寻找搭子",
    description: "控制搭子发布入口与新活动写入。",
    defaultEnabled: true,
    defaultRolloutStatus: "PUBLIC",
    riskLevel: "medium",
  },
  {
    key: "anonymous",
    label: "匿名表达",
    description: "控制树洞与匿名发布；关闭时服务端拒绝新的匿名内容。",
    defaultEnabled: true,
    defaultRolloutStatus: "PUBLIC",
    riskLevel: "high",
  },
  {
    key: "aiDisclosureUi",
    label: "AI 内容声明",
    description: "控制 AI 辅助和 AI 生成声明入口；关闭时仍保留历史声明展示。",
    defaultEnabled: true,
    defaultRolloutStatus: "PUBLIC",
    riskLevel: "medium",
  },
];

export function featureDefinition(key: PlatformFeatureKey) {
  return PLATFORM_FEATURE_DEFINITIONS.find((item) => item.key === key)!;
}

export function defaultFeatureRolloutStatus(
  definition: PlatformFeatureDefinition,
): PlatformFeatureRolloutStatus {
  return (
    definition.defaultRolloutStatus ??
    (definition.defaultEnabled ? "PUBLIC" : "OFF")
  );
}

export function isFeaturePublic(
  features: Partial<Record<PlatformFeatureKey, PlatformFeatureRolloutStatus>> | undefined,
  key: PlatformFeatureKey,
) {
  return (
    features?.[key] ?? defaultFeatureRolloutStatus(featureDefinition(key))
  ) === "PUBLIC";
}

export function featureRolloutStatus(
  features: Partial<Record<PlatformFeatureKey, PlatformFeatureRolloutStatus>> | undefined,
  key: PlatformFeatureKey,
) {
  return features?.[key] ?? defaultFeatureRolloutStatus(featureDefinition(key));
}

export function isFeatureAvailable(
  features: Partial<Record<PlatformFeatureKey, PlatformFeatureRolloutStatus>> | undefined,
  key: PlatformFeatureKey,
) {
  return featureRolloutStatus(features, key) !== "OFF";
}

export const PUBLISH_TYPE_FEATURE_KEYS = {
  market: "idleMarketplace",
  errand: "campusHelp",
  skills: "skillService",
  buddy: "buddy",
  treehole: "anonymous",
  "create-circle": "circleCreation",
} as const satisfies Partial<Record<string, PlatformFeatureKey>>;

export function isPublishTypePublic(
  features: Partial<Record<PlatformFeatureKey, PlatformFeatureRolloutStatus>> | undefined,
  type: string,
) {
  const key = PUBLISH_TYPE_FEATURE_KEYS[
    type as keyof typeof PUBLISH_TYPE_FEATURE_KEYS
  ];
  return key ? isFeaturePublic(features, key) : true;
}

export function isPublishTypeAvailable(
  features: Partial<Record<PlatformFeatureKey, PlatformFeatureRolloutStatus>> | undefined,
  type: string,
) {
  const key = PUBLISH_TYPE_FEATURE_KEYS[
    type as keyof typeof PUBLISH_TYPE_FEATURE_KEYS
  ];
  return key ? isFeatureAvailable(features, key) : true;
}
