export const CIRCUIT_BREAKER_KEYS = [
  "registration",
  "publishing",
  "comments",
  "messages",
  "uploads",
  "payments",
  "promotions",
] as const;

export type CircuitBreakerKey = (typeof CIRCUIT_BREAKER_KEYS)[number];

export const CIRCUIT_BREAKER_DEFINITIONS: Array<{
  key: CircuitBreakerKey;
  label: string;
  description: string;
}> = [
  { key: "registration", label: "新用户注册", description: "停止创建新账号，不影响登录和找回密码。" },
  { key: "publishing", label: "内容发布", description: "停止发布、编辑和删除公开内容，保留草稿读取。" },
  { key: "comments", label: "评论互动", description: "停止评论及评论点赞，不影响浏览已有讨论。" },
  { key: "messages", label: "私信发送", description: "停止新会话、消息发送与召回，保留历史消息读取。" },
  { key: "uploads", label: "文件上传", description: "停止签名、完成和删除媒体，已有媒体仍可读取。" },
  { key: "payments", label: "订单支付", description: "停止创建订单和支付回调，不影响订单查询。" },
  { key: "promotions", label: "推广投放", description: "停止推广送审、投放事件和额度扣减。" },
];

export type CircuitBreakerViewModel = {
  key: CircuitBreakerKey;
  label: string;
  description: string;
  blocked: boolean;
  reason: string;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
};

export function circuitBreakerForRequest(
  pathname: string,
  method: string,
): CircuitBreakerKey | null {
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return null;
  if (pathname === "/api/auth/register") return "registration";
  if (pathname.startsWith("/api/media/")) return "uploads";
  if (pathname.startsWith("/api/commerce/")) return "payments";
  if (pathname.startsWith("/api/me/promotions") || pathname.startsWith("/api/ads/events")) return "promotions";
  if (pathname.includes("/comments")) return "comments";
  if (pathname.startsWith("/api/conversations")) {
    if (pathname.endsWith("/read") || pathname.endsWith("/request")) return null;
    return "messages";
  }
  if (pathname === "/api/posts") return "publishing";
  if (/^\/api\/posts\/[^/]+(?:\/coauthors\/[^/]+)?$/.test(pathname)) return "publishing";
  return null;
}
