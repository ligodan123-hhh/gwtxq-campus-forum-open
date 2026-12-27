export type SocialNotificationEventType =
  | "LIKE_POST"
  | "BOOKMARK_POST"
  | "FOLLOW_USER"
  | "COMMENT_POST"
  | "REPLY_COMMENT";

export type SocialNotificationPresentation = {
  eventType: SocialNotificationEventType;
  actionText: string;
  previewText: string | null;
};

export function inferSocialNotificationEvent(input: {
  eventKey?: string | null;
  category?: string | null;
  title?: string | null;
  body?: string | null;
  subtype?: string | null;
}): SocialNotificationPresentation | null {
  const key = input.eventKey ?? "";
  const subtype = input.subtype ?? "";
  let eventType: SocialNotificationEventType | null = null;
  if (key.startsWith("like:") || subtype === "like") eventType = "LIKE_POST";
  else if (
    key.startsWith("save:") ||
    key.startsWith("bookmark:") ||
    subtype === "save" ||
    subtype === "bookmark"
  )
    eventType = "BOOKMARK_POST";
  else if (key.startsWith("follow:") || subtype === "follow")
    eventType = "FOLLOW_USER";
  else if (
    key.startsWith("reply:") ||
    subtype === "reply" ||
    input.title?.includes("回复了你的评论")
  )
    eventType = "REPLY_COMMENT";
  else if (
    key.startsWith("comment:") ||
    subtype === "comment" ||
    input.category === "comments"
  )
    eventType = "COMMENT_POST";
  if (!eventType) return null;
  const actionText: Record<SocialNotificationEventType, string> = {
    LIKE_POST: "赞了你的帖子",
    BOOKMARK_POST: "收藏了你的帖子",
    FOLLOW_USER: "关注了你",
    COMMENT_POST: "评论了你的帖子",
    REPLY_COMMENT: "回复了你的评论",
  };
  const previewText =
    eventType === "COMMENT_POST" || eventType === "REPLY_COMMENT"
      ? (input.body?.trim() || null)
      : null;
  return { eventType, actionText: actionText[eventType], previewText };
}
