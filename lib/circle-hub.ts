import type { CircleFeatureType } from "@/lib/mock-data";

export type CircleHubTab = "features" | "mine" | "discover";

export type FeatureCircleAccent = "teal" | "blue" | "gold" | "coral" | "mint" | "ink";

export type CircleHubItemViewModel = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  featureType?: CircleFeatureType;
  official: boolean;
  joined: boolean;
  owner: boolean;
  role: string | null;
  memberCount: number;
  postCount: number;
  activityLabel: string;
  accent: FeatureCircleAccent;
  avatarMediaId?: string | null;
  avatarUrl?: string | null;
};

/**
 * 功能圈详情页扩展元数据：用于头部氛围、介绍分区、内容卡差异化。
 * - sceneTag: 头部场景标签（隐喻功能圈定位）
 * - tagline: 介绍分区一句话标语
 * - rules: 使用规范条目
 * - faq: 常见问题
 */
export type FeatureCircleMeta = {
  sceneTag: string;
  tagline: string;
  rules: string[];
  faq: Array<{ q: string; a: string }>;
};

export const FEATURE_CIRCLE_META: Record<CircleFeatureType, FeatureCircleMeta> = {
  market: {
    sceneTag: "闲置流转",
    tagline: "校内闲置流转，沟通后当面交付。",
    rules: [
      "仅限校园场景内的实物闲置",
      "禁止发布虚拟商品、账号交易",
      "需校内当面交付，不提供物流",
      "价格需明确，议价在聊天中进行",
    ],
    faq: [
      { q: "如何交付？", a: "联系卖家后约在校内公共区域当面交付。" },
      { q: "能退款吗？", a: "平台不介入资金，请当面验货后再完成交易。" },
    ],
  },
  errand: {
    sceneTag: "即时协作",
    tagline: "发布校内即时需求，对方响应、你确认后进入协作聊天。",
    rules: [
      "仅限校内可完成的临时任务",
      "酬谢说明需真实，接受响应前双方确认",
      "平台不代收资金，酬谢由双方线下自行约定",
      "禁止发布违反校规或法律法规的需求",
    ],
    faq: [
      { q: "怎样开始协作？", a: "同学先响应需求，发起人接受后系统才会开放已有聊天入口。" },
      { q: "完不成怎么办？", a: "在协作聊天里说明情况，双方协商取消即可。" },
    ],
  },
  skills: {
    sceneTag: "技能预约",
    tagline: "分享可提供的技能服务，先预约再沟通。",
    rules: [
      "仅限本校同学提供的技能服务",
      "需提前预约，不接受即时上门",
      "服务范围与价格需在发布时明确",
      "禁止发布需要资质才能提供的专业服务",
    ],
    faq: [
      { q: "如何预约？", a: "点击「预约并联系」填写期望时间，对方确认后进入聊天。" },
      { q: "可以取消预约吗？", a: "可以，在协作聊天里说明并取消即可。" },
    ],
  },
  buddy: {
    sceneTag: "结伴同行",
    tagline: "寻找运动、学习和校园活动同行同学。",
    rules: [
      "仅限校内或同学间的结伴活动",
      "活动时间、地点、人数需明确",
      "禁止发布商业性质的活动招募",
      "请尊重同学意愿，不强制参与",
    ],
    faq: [
      { q: "怎么加入？", a: "先申请加入；发起人接受后，系统会把成员加入本次搭子群聊。" },
      { q: "人数满了还能加吗？", a: "满员后无法加入，可联系发起人协调。" },
    ],
  },
  lost: {
    sceneTag: "失物找回",
    tagline: "发布丢失或捡到信息，通过站内消息核对。",
    rules: [
      "需如实描述物品特征和丢失/捡到场景",
      "认领时需提供核对信息，避免误领",
      "禁止发布涉及贵重物品的悬赏交易",
      "平台不介入线下交接，请选择公共区域",
    ],
    faq: [
      { q: "如何认领？", a: "点击「提交并联系」填写核对信息，对方确认后进入聊天。" },
      { q: "找不到失主怎么办？", a: "可交至学校失物招领处，并在帖子更新状态。" },
    ],
  },
  treehole: {
    sceneTag: "匿名树洞",
    tagline: "匿名表达校园心情，仍受社区规范保护。",
    rules: [
      "匿名发布，但需遵守社区规范",
      "禁止人身攻击、恶意爆料",
      "禁止涉及他人隐私的具体信息",
      "情绪表达请勿影响他人正常学习生活",
    ],
    faq: [
      { q: "真的匿名吗？", a: "前端展示匿名昵称，平台保留违规追溯权利。" },
      { q: "能删除吗？", a: "发布者可在自己的草稿箱或主页删除。" },
    ],
  },
};

export const FEATURE_CIRCLE_DEFINITIONS: ReadonlyArray<
  Omit<
    CircleHubItemViewModel,
    "joined" | "owner" | "role" | "memberCount" | "postCount" | "activityLabel"
  >
> = [
  {
    id: "feature-market",
    slug: "market",
    name: "闲置二手",
    description: "发布校园闲置，沟通后校内当面交付。",
    category: "校园互助",
    featureType: "market",
    official: true,
    accent: "gold",
  },
  {
    id: "feature-errand",
    slug: "errand",
    name: "校园即时互助",
    description: "发布校内临时需求，响应被接受后进入协作聊天。",
    category: "校园互助",
    featureType: "errand",
    official: true,
    accent: "coral",
  },
  {
    id: "feature-skills",
    slug: "skills",
    name: "同校技能",
    description: "分享可提供的技能服务，先预约再沟通。",
    category: "技能服务",
    featureType: "skills",
    official: true,
    accent: "blue",
  },
  {
    id: "feature-buddy",
    slug: "buddy",
    name: "寻找搭子",
    description: "寻找运动、学习和校园活动同行同学。",
    category: "同学社交",
    featureType: "buddy",
    official: true,
    accent: "teal",
  },
  {
    id: "feature-lost",
    slug: "lost-found",
    name: "失物招领",
    description: "发布丢失或捡到信息，通过站内消息核对。",
    category: "校园互助",
    featureType: "lost",
    official: true,
    accent: "mint",
  },
  {
    id: "feature-treehole",
    slug: "treehole",
    name: "树洞吐槽",
    description: "匿名表达校园心情，仍受社区规范保护。",
    category: "校园讨论",
    featureType: "treehole",
    official: true,
    accent: "ink",
  },
] as const;
