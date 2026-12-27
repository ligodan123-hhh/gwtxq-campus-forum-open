export type AnnouncementKind =
  | "normal"
  | "important"
  | "required"
  | "maintenance";

export type AnnouncementAudience =
  | "everyone"
  | "authenticated"
  | "verified";

export type AnnouncementStatus =
  | "draft"
  | "scheduled"
  | "published"
  | "paused"
  | "expired"
  | "withdrawn";

/**
 * One underlying notice model drives every in-product surface. A notice may
 * target several placements at once; the client renders each active notice in
 * every matching slot.
 */
export type AnnouncementPlacement =
  | "global_banner"
  | "top_banner"
  | "home_inline"
  | "page_guidance"
  | "modal"
  | "notification_center";

export const ANNOUNCEMENT_PLACEMENTS: readonly AnnouncementPlacement[] = [
  "global_banner",
  "top_banner",
  "home_inline",
  "page_guidance",
  "modal",
  "notification_center",
];

export type AnnouncementReceipt = {
  version: number;
  readAt: string | null;
  dismissedAt: string | null;
  confirmedAt: string | null;
};

export type AnnouncementCta = {
  label: string;
  // Always a safe in-app path (validated by safeInternalAnnouncementPath).
  path: string;
};

export type AnnouncementViewModel = {
  id: string;
  key: string;
  kind: AnnouncementKind;
  audience: AnnouncementAudience;
  placements: AnnouncementPlacement[];
  priority: number;
  status: AnnouncementStatus;
  version: number;
  title: string;
  body: string;
  cta: AnnouncementCta | null;
  dismissible: boolean;
  requireAck: boolean;
  startsAt: string | null;
  endsAt: string | null;
  publishedAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
  updatedAt: string;
  updatedBy: string | null;
  receipt: AnnouncementReceipt | null;
};

export const announcementKindLabels: Record<AnnouncementKind, string> = {
  normal: "普通公告",
  important: "重要公告",
  required: "必须确认",
  maintenance: "维护公告",
};

export const announcementAudienceLabels: Record<AnnouncementAudience, string> = {
  everyone: "所有访客",
  authenticated: "已登录用户",
  verified: "已认证用户",
};

export const announcementStatusLabels: Record<AnnouncementStatus, string> = {
  draft: "草稿",
  scheduled: "已排期",
  published: "已发布",
  paused: "已暂停",
  expired: "已过期",
  withdrawn: "已撤回",
};

export const announcementPlacementLabels: Record<AnnouncementPlacement, string> = {
  global_banner: "全局横幅",
  top_banner: "顶部横幅",
  home_inline: "首页提示",
  page_guidance: "页面指引",
  modal: "必要弹层",
  notification_center: "通知中心",
};

/**
 * Whether a notice should render in a given slot. `global_banner` is the
 * legacy catch-all placement, so existing notices (which default to it) keep
 * appearing in the modal and home surfaces exactly as before.
 */
export function announcementTargetsPlacement(
  view: { placements: AnnouncementPlacement[] },
  placement: AnnouncementPlacement,
): boolean {
  const placements = view.placements?.length ? view.placements : ["global_banner"];
  return placements.includes(placement) || placements.includes("global_banner");
}

/**
 * CTA targets must be safe internal paths only. Reject protocol-relative URLs,
 * backslashes, external hosts, javascript:/data: targets and overly long values
 * so the admin can never inject a dangerous URL or markup through a notice.
 */
export function safeInternalAnnouncementPath(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const path = value.trim();
  if (!path) return null;
  if (path.length > 200) return null;
  if (!path.startsWith("/")) return null;
  if (path.startsWith("//")) return null;
  if (/[\\\s]/.test(path)) return null;
  const lowered = path.toLowerCase();
  if (
    lowered.startsWith("/\\") ||
    lowered.startsWith("javascript:") ||
    lowered.startsWith("data:") ||
    lowered.startsWith("vbscript:")
  ) {
    return null;
  }
  // Allow a single internal path with optional query/hash, no protocol host.
  if (!/^\/[A-Za-z0-9\-._~!$&'()*+,;=:@/%?#]*$/.test(path)) return null;
  return path;
}
