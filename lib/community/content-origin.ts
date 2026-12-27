import type { ContentOriginViewModel } from "@/lib/community/types";

export function buildContentOrigin(input: {
  anonymous: boolean;
  organization: boolean;
  sourceType: "hall" | "circle" | "feature";
  sourceName: string;
  sourceSlug?: string;
  sourceAvatarUrl?: string | null;
  sourceClosed?: boolean;
  authorName: string;
  authorHref: string;
}): ContentOriginViewModel {
  if (input.anonymous) {
    return {
      kind: "anonymous",
      label: "匿名发布",
      name: input.sourceName,
      href: input.sourceSlug ? `/circles/${input.sourceSlug}` : undefined,
      avatarUrl: input.sourceAvatarUrl,
      tone: "feature",
    };
  }
  if (input.organization) {
    return {
      kind: "organization",
      label: "认证实体账号发布",
      name: input.authorName,
      href: input.authorHref,
      tone: "neutral",
    };
  }
  if (input.sourceType === "feature") {
    return {
      kind: "feature",
      label: "功能信息",
      name: input.sourceName,
      href: input.sourceSlug ? `/circles/${input.sourceSlug}` : undefined,
      avatarUrl: input.sourceAvatarUrl,
      tone: "feature",
    };
  }
  if (input.sourceType === "circle") {
    return {
      kind: "circle",
      label: input.sourceClosed ? "原所属圈子已关闭" : "圈子动态",
      name: input.sourceName,
      href: input.sourceSlug ? `/circles/${input.sourceSlug}` : undefined,
      avatarUrl: input.sourceAvatarUrl,
      tone: "circle",
      closed: input.sourceClosed,
    };
  }
  return {
    kind: "daily",
    label: "校园日常",
    name: input.authorName,
    href: input.authorHref,
    tone: "neutral",
  };
}
