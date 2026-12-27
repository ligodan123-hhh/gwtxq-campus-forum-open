import type { ManagementCapability } from "@/lib/management";
import { rankSearchCandidate } from "@/lib/search-ranking";

export type AdminCommandAction = {
  key: string;
  title: string;
  description: string;
  aliases: readonly string[];
  route: string;
  capability: ManagementCapability;
};

/** Admin routes are code-owned. Neither API input nor database content can
 * provide a route for the command palette. */
export const SAFE_ADMIN_COMMAND_ACTIONS: readonly AdminCommandAction[] = [
  {
    key: "content-review",
    title: "内容审核",
    description: "处理待审核、风险内容和已下架内容。",
    aliases: ["审核帖子", "风险内容", "内容治理"],
    route: "/admin?section=content",
    capability: "content.review",
  },
  {
    key: "student-verification",
    title: "学生认证工作台",
    description: "处理广外在校生与历史身份申请。",
    aliases: ["学信网", "身份审核", "学生认证"],
    route: "/admin?section=verifications",
    capability: "verification.review",
  },
  {
    key: "recommendation-settings",
    title: "推荐设置",
    description: "查看版本、受限权重、回滚与得分解释。",
    aliases: ["推荐算法", "推荐运营", "信息流权重"],
    route: "/admin?section=flags&panel=recommendation",
    capability: "feature.configure",
  },
  {
    key: "search-operations",
    title: "搜索运营",
    description: "查看搜索词、无结果查询和安全 Action 别名。",
    aliases: ["搜索设置", "同义词", "功能直达"],
    route: "/admin?section=flags&panel=search",
    capability: "feature.configure",
  },
  {
    key: "safety-rules",
    title: "安全规则",
    description: "维护字面量风险信号及审核路由。",
    aliases: ["风控规则", "敏感词", "内容安全"],
    route: "/admin?section=flags&panel=safety",
    capability: "feature.configure",
  },
  {
    key: "system-status",
    title: "系统状态",
    description: "检查数据库、对象存储、邮件和任务状态。",
    aliases: ["健康检查", "服务状态", "系统健康"],
    route: "/admin?section=system",
    capability: "system.read",
  },
  {
    key: "user-management",
    title: "用户管理",
    description: "检索账号、限制、身份与安全事件。",
    aliases: ["查用户", "封禁用户", "账号管理"],
    route: "/admin?section=users",
    capability: "user.read",
  },
  {
    key: "governance-cases",
    title: "举报与治理案件",
    description: "进入举报、证据、处置和申诉闭环。",
    aliases: ["举报", "案件", "处罚"],
    route: "/admin?section=cases",
    capability: "report.read",
  },
] as const;

export function findAdminCommandActions(
  query: string,
  capabilities: readonly ManagementCapability[],
) {
  return SAFE_ADMIN_COMMAND_ACTIONS.flatMap((action) => {
    if (!capabilities.includes(action.capability)) return [];
    if (!query.trim()) return [{ action, score: 0 }];
    const rank = rankSearchCandidate({
      query,
      canonical: [action.title],
      aliases: action.aliases,
      structured: [action.description, action.key],
    });
    return rank ? [{ action, score: rank.score }] : [];
  }).sort(
    (left, right) =>
      right.score - left.score || left.action.title.localeCompare(right.action.title),
  );
}
