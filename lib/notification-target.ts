import { sanitizeInternalHref } from "@/lib/navigation";

export type NotificationTarget = {
  href: string;
  label: string;
};

export function resolveNotificationTarget(
  entityType: string | null | undefined,
  entityId: string | null | undefined,
  category?: string,
): NotificationTarget | null {
  if (!entityType || !entityId) return null;
  if (entityType === "post")
    return {
      href: `/posts/${entityId}${category === "comments" ? "#comments" : ""}`,
      label: category === "comments" ? "查看评论" : "查看内容",
    };
  if (entityType === "profile" || entityType === "user")
    return { href: `/profile/${entityId}`, label: "查看主页" };
  if (entityType === "conversation")
    return {
      href: `/messages?mode=chat&conversation=${encodeURIComponent(entityId)}`,
      label: "打开会话",
    };
  if (entityType === "workflow")
    return {
      href: `/me/tasks?workflow=${encodeURIComponent(entityId)}`,
      label: "查看任务",
    };
  if (entityType === "badge")
    return {
      href: `/me/badges?badge=${encodeURIComponent(entityId)}`,
      label: "查看徽章",
    };
  if (entityType === "verification")
    return { href: "/settings/verification", label: "查看认证进度" };
  if (entityType === "moderation_action")
    return {
      href: `/settings/safety?tab=status&action=${encodeURIComponent(entityId)}`,
      label: "查看原因与申诉",
    };
  if (entityType === "moderation_appeal")
    return { href: "/settings/safety?tab=appeals", label: "查看申诉结果" };
  if (entityType === "report_case")
    return { href: "/settings/safety?tab=reports", label: "查看处理结果" };
  if (entityType === "circle")
    return { href: `/circles/${encodeURIComponent(entityId)}?from=/messages`, label: "查看圈子" };
  return null;
}

export function resolveMockNotificationTarget(input: {
  category: string;
  subtype?: string;
  postId?: string;
  actorId?: string;
  targetHref?: string;
}): NotificationTarget | null {
  const explicitTarget = sanitizeInternalHref(input.targetHref);
  if (explicitTarget) return { href: explicitTarget, label: "查看详情" };
  if (input.postId)
    return resolveNotificationTarget(
      "post",
      input.postId,
      input.category === "comments" ? "comments" : input.category,
    );
  if (input.subtype === "follow" && input.actorId)
    return resolveNotificationTarget("profile", input.actorId);
  return null;
}
