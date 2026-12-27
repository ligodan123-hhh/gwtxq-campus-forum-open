import type { BadgeDefinition } from "@/lib/badges";

export type BadgeBenefit = {
  level?: 1 | 2 | 3 | 4 | 5;
  label: string;
  description: string;
};

export type BadgeMotivationViewModel = {
  title: string;
  value: string;
  trustBoundary: string;
  placement: string;
};

export function badgeMotivation(
  definition: BadgeDefinition,
): BadgeMotivationViewModel {
  if (definition.kind === "certification")
    return {
      title: "经过平台核验的校园身份",
      value:
        "让同学知道该身份已经过校园同学圈核验，适合在主页和非匿名交流中建立基础信任。",
      trustBoundary:
        "不代表学校官方认证，也不能购买或通过成长值兑换。",
      placement: "固定显示在昵称旁，不占三个成就展示位。",
    };
  if (definition.kind === "functional")
    return {
      title: "把已有资格解释清楚",
      value:
        "用于说明账号已经具备某项社区能力，方便本人理解资格来源和使用范围。",
      trustBoundary:
        "真实权限只由服务端身份、角色和权益记录决定，展示徽章不会授予权限。",
      placement:
        definition.showcasePolicy === "public_optional"
          ? "可自选放入主页展示位；移除展示不影响资格。"
          : "仅本人可见，不进入公开展示位。",
    };
  if (definition.kind === "role")
    return {
      title: "说明正在承担的真实职责",
      value:
        "帮助成员识别圈主、圈子管理员或平台工作人员，知道谁能处理对应范围的问题。",
      trustBoundary:
        "角色撤销或任期结束后会失效，不能靠普通互动或付费获得。",
      placement: "只在对应圈子、群聊或治理场景显示。",
    };
  if (definition.category === "reputation")
    return {
      title: "用完成记录证明可靠经历",
      value:
        "在二手、跑腿、技能、搭子或失物协作中，给对方一个可核查的经历参考。",
      trustBoundary:
        "只统计双方确认的有效完成记录；单方点击、自我互动和取消流程均不计入。",
      placement: "可作为主徽章展示，并在相关协作场景中克制出现。",
    };
  if (definition.kind === "achievement")
    return {
      title: "保留一段值得纪念的社区经历",
      value:
        "记录第一次发声、第一次帮忙或经平台确认的特别贡献，让主页更像真实成长册。",
      trustBoundary:
        "不会提高信息流推荐权重，也不能购买或转让。",
      placement: "获得后可自选放入三个主页展示位。",
    };
  return {
    title: "让持续贡献留下可信记录",
    value:
      "把审核通过的表达、互助和服务经历沉淀为阶段荣誉，而不是只追逐点赞数量。",
    trustBoundary:
      "重复事件、删除内容和无效流程不会计入，成长荣誉不能购买。",
    placement: "可自选放入主页展示位；帖子和评论只显示主徽章。",
  };
}

const sourceHref: Record<string, string> = {
  market: "/circles/market",
  errand: "/circles/errand",
  lost: "/circles/lost-found",
  skills: "/circles/skills",
  buddy: "/circles/buddy",
  treehole: "/circles/treehole",
  circle: "/circles",
  community: "/",
  activity: "/",
};

export function badgeActionHref(definition: BadgeDefinition) {
  return sourceHref[definition.source ?? ""] ?? "/";
}

export function badgeBenefits(definition: BadgeDefinition): BadgeBenefit[] {
  if (definition.kind === "certification")
    return [
      {
        label: "校园身份标识",
        description:
          "认证状态固定显示在昵称旁，用于增加可信度；不代表学校官方认证，也不限制基础社区功能。",
      },
    ];
  if (definition.kind === "role")
    return [
      {
        label: "圈内角色",
        description:
          "仅在对应圈子内说明圈主或管理员身份，不占用个人成就展示位。",
      },
    ];
  if (definition.kind === "achievement")
    return [
      {
        label: "纪念展示",
        description:
          "记录一次值得纪念的校园社区经历，可由用户自行放入个人主页展示位。",
      },
    ];
  if (definition.kind === "functional")
    return [
      {
        label: "功能凭证",
        description:
          "展示当前可使用的社区资格；真实权限来自服务端权益记录，移除展示不会失去权限。",
      },
    ];
  return [
    {
      label: "成长荣誉",
      description:
        "等级来自有效行为和真实完成记录，用于说明经历与可靠度，不提供流量加权或核心功能特权。",
    },
    {
      label: "主页展示",
      description:
        "获得后可自行放入三个成就展示位；是否展示完全由用户决定。",
    },
  ];
}
