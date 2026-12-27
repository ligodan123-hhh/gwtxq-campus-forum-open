import type { CapabilityKey } from "@/lib/campus-capabilities";
import { rankSearchCandidate, type SearchRank } from "@/lib/search-ranking";

export type SearchActionKey =
  | "account-security"
  | "student-verification"
  | "find-buddy"
  | "publish-help"
  | "privacy-settings"
  | "report-safety"
  | "messages"
  | "circles"
  | "community-guidelines"
  | "growth-badges"
  | "bookmarks";

export type SearchActionDefinition = {
  key: SearchActionKey;
  title: string;
  description: string;
  aliases: readonly string[];
  keywords: readonly string[];
  category: "account" | "identity" | "community" | "publish" | "safety" | "growth";
  icon: "key" | "badge-check" | "users" | "plus" | "shield" | "message" | "circle" | "book" | "award";
  route: string;
  requiredCapability?: CapabilityKey;
};
/** Routes are code-owned. Database overrides may change aliases, visibility
 * and bounded boosts, but can never provide a route. */
export const SAFE_SEARCH_ACTIONS: readonly SearchActionDefinition[] = [
  {
    key: "account-security",
    title: "账户安全与修改密码",
    description: "修改登录密码、查看账号安全与数据请求。",
    aliases: ["改密码", "修改密码", "账号安全"],
    keywords: ["密码", "安全", "找回密码"],
    category: "account",
    icon: "key",
    route: "/settings/security",
  },
  {
    key: "student-verification",
    title: "广外在校生认证",
    description: "使用学信网在线验证码申请广外在校生身份核验。",
    aliases: ["学生认证", "校园认证", "在校生认证", "学信网认证"],
    keywords: ["身份", "认证", "学生", "学信网"],
    category: "identity",
    icon: "badge-check",
    route: "/settings/verification",
  },
  {
    key: "find-buddy",
    title: "寻找搭子",
    description: "寻找自习、运动、吃饭或活动搭子。",
    aliases: ["找搭子", "搭子", "约搭子"],
    keywords: ["羽毛球", "自习", "饭搭子", "运动搭子"],
    category: "community",
    icon: "users",
    route: "/circles/buddy",
    requiredCapability: "buddy.publish",
  },
  {
    key: "publish-help",
    title: "发起校园即时互助",
    description: "发布临时借物、代送、帮带或其他校内互助。",
    aliases: ["发互助", "校园互助", "帮带雨伞", "找人帮忙"],
    keywords: ["跑腿", "借伞", "代送", "即时互助"],
    category: "publish",
    icon: "plus",
    route: "/post/new?type=errand&from=%2Fsearch",
    requiredCapability: "errand.publish",
  },
  {
    key: "privacy-settings",
    title: "隐私与安全设置",
    description: "管理资料可见范围、私信权限、拉黑与举报记录。",
    aliases: ["隐私", "隐私设置", "谁能看我", "拉黑"],
    keywords: ["可见范围", "黑名单", "私信权限"],
    category: "safety",
    icon: "shield",
    route: "/settings/safety",
  },
  {
    key: "report-safety",
    title: "举报与处理进度",
    description: "查看已提交举报、平台处理状态和申诉入口。",
    aliases: ["举报", "举报进度", "申诉", "违规处理"],
    keywords: ["安全", "反馈", "处理记录"],
    category: "safety",
    icon: "shield",
    route: "/settings/safety?tab=reports",
  },
  {
    key: "messages",
    title: "消息中心",
    description: "进入聊天、联系人和平台通知。",
    aliases: ["消息", "聊天", "联系人", "通知"],
    keywords: ["私信", "会话"],
    category: "community",
    icon: "message",
    route: "/messages",
  },
  {
    key: "circles",
    title: "校园圈子",
    description: "发现同学圈、功能圈和已加入的圈子。",
    aliases: ["圈子", "同学圈", "兴趣圈"],
    keywords: ["社群", "英语角", "摄影圈"],
    category: "community",
    icon: "circle",
    route: "/circles",
  },
  {
    key: "community-guidelines",
    title: "社区规范",
    description: "查看发布、互动、举报和平台治理规则。",
    aliases: ["社区规范", "规则", "发帖规则"],
    keywords: ["违规", "审核", "内容规范"],
    category: "safety",
    icon: "book",
    route: "/community-guidelines",
  },
  {
    key: "growth-badges",
    title: "成长徽章",
    description: "查看成长记录、徽章条件和当前进度。",
    aliases: ["徽章", "成长", "成长系统"],
    keywords: ["任务", "成就", "等级"],
    category: "growth",
    icon: "award",
    route: "/me/badges",
  },
  {
    key: "bookmarks",
    title: "我的收藏",
    description: "查看已收藏的内容，并整理到不同收藏夹。",
    aliases: ["书签", "收藏", "我的收藏", "收藏夹"],
    keywords: ["保存内容", "稍后看", "收藏夹", "书签夹"],
    category: "community",
    icon: "book",
    route: "/me/collections",
  },
] as const;

export type SearchActionOverride = {
  key: string;
  aliases: string[];
  keywords: string[];
  boost: number;
  enabled: boolean;
};

export function findSearchActions(
  query: string,
  overrides: readonly SearchActionOverride[] = [],
) {
  const overrideByKey = new Map(overrides.map((item) => [item.key, item]));
  return SAFE_SEARCH_ACTIONS.flatMap((action) => {
    const override = overrideByKey.get(`action:${action.key}`);
    if (override && !override.enabled) return [];
    const rank = rankSearchCandidate({
      query,
      canonical: [action.title],
      aliases: [...action.aliases, ...(override?.aliases ?? [])],
      structured: [...action.keywords, ...(override?.keywords ?? [])],
      boost: override?.boost ?? 0,
    });
    return rank ? [{ action, rank }] : [];
  }).sort((left, right) => right.rank.score - left.rank.score || left.action.key.localeCompare(right.action.key));
}

export type RankedSearchAction = ReturnType<typeof findSearchActions>[number] & {
  rank: SearchRank;
};
