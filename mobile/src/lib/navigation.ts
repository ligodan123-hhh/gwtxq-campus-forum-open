import type { RootStackParamList } from "../navigation/types";

// 挪车/技能/失物/树洞四类有结构化专用详情；market/buddy 仍走普通帖子详情。
const STRUCTURED_FEATURE_TYPES = new Set(["errand", "skills", "lost", "treehole"]);

/**
 * Turn a web-path href (the shape the server hands back in search results,
 * notification targets and content `detailHref`s) into a typed navigation
 * target. Keeping this in one place means every surface that follows a server
 * link resolves the same way, and unknown shapes simply fall through to null
 * instead of crashing.
 */
export type ResolvedTarget =
  | { name: "PostDetail"; params: RootStackParamList["PostDetail"] }
  | {
      name: "FeatureCircleDetail";
      params: RootStackParamList["FeatureCircleDetail"];
    }
  | { name: "CircleDetail"; params: RootStackParamList["CircleDetail"] }
  | { name: "Profile"; params: RootStackParamList["Profile"] }
  | { name: "Conversation"; params: RootStackParamList["Conversation"] }
  | { name: "WorkflowDetail"; params: RootStackParamList["WorkflowDetail"] }
  | { name: "BadgeDetail"; params: RootStackParamList["BadgeDetail"] }
  | { name: "Safety"; params: RootStackParamList["Safety"] }
  | { name: "Tasks"; params: undefined }
  | { name: "Badges"; params: undefined }
  | { name: "Verification"; params: undefined };

// The pure URL contract must also compile in Web builds without native packages.
type OpenTargetArgs = {
  [Name in ResolvedTarget["name"]]: undefined extends RootStackParamList[Name]
    ? [name: Name]
    : [name: Name, params: RootStackParamList[Name]]
}[ResolvedTarget["name"]];
type TargetNavigator = { navigate: (...args: OpenTargetArgs) => void };

export function resolveHref(href: string | null | undefined): ResolvedTarget | null {
  if (!href || !href.startsWith("/") || href.startsWith("//")) return null;
  const clean = href.split(/[?#]/)[0].replace(/\/+$/, "");
  if (!clean) return null;

  const part = (value: string) => { try { const decoded = decodeURIComponent(value); return decoded && !/[\\/\u0000-\u001f]/.test(decoded) ? decoded : null; } catch { return null; } };
  const query = new URLSearchParams(href.split("?")[1]?.split("#")[0]);
  if (clean === "/settings/safety") {
    const tab = query.get("tab");
    return { name: "Safety", params: { tab: tab === "reports" || tab === "appeals" ? tab : "status" } };
  }
  if (clean === "/messages" && query.has("conversation")) {
    const conversationId = part(query.get("conversation") ?? "");
    return conversationId ? { name: "Conversation", params: { conversationId } } : null;
  }
  if (clean === "/me/tasks") {
    if (!query.has("workflow")) return { name: "Tasks", params: undefined };
    const workflowId = part(query.get("workflow") ?? "");
    return workflowId ? { name: "WorkflowDetail", params: { workflowId } } : null;
  }
  if (clean === "/me/badges") {
    if (!query.has("badge")) return { name: "Badges", params: undefined };
    const badgeId = part(query.get("badge") ?? "");
    return badgeId ? { name: "BadgeDetail", params: { badgeId } } : null;
  }
  if (clean === "/settings/verification") return { name: "Verification", params: undefined };
  const workflow = clean.match(/^\/workflows\/([^/]+)$/);
  if (workflow) { const workflowId = part(workflow[1]); return workflowId ? { name: "WorkflowDetail", params: { workflowId } } : null; }

  const featureDetail = clean.match(/^\/feature\/([^/]+)\/([^/]+)$/);
  if (featureDetail) {
    const featureType = part(featureDetail[1]);
    const postId = part(featureDetail[2]);
    if (featureType && postId) {
      // 四类结构化功能帖有专用详情；其余类型回落到普通帖子详情。
      return STRUCTURED_FEATURE_TYPES.has(featureType)
        ? { name: "FeatureCircleDetail", params: { postId, featureType } }
        : { name: "PostDetail", params: { postId } };
    }
    return null;
  }

  const post = clean.match(/^\/posts\/([^/]+)$/);
  if (post) { const postId = part(post[1]); return postId ? { name: "PostDetail", params: { postId } } : null; }

  const circle = clean.match(/^\/circles\/([^/]+)$/);
  if (circle) { const slug = part(circle[1]); return slug ? { name: "CircleDetail", params: { slug } } : null; }

  const profile = clean.match(/^\/profiles?\/([^/]+)$/);
  if (profile) { const userId = part(profile[1]); return userId ? { name: "Profile", params: { userId } } : null; }

  const conversation = clean.match(/^\/conversations\/([^/]+)$/);
  if (conversation) { const conversationId = part(conversation[1]); return conversationId ? { name: "Conversation", params: { conversationId } } : null; }

  return null;
}

/** Keep a usable back destination when a link enters a secondary screen. */
export function resolveNativeLinkState(path: string) {
  const target = resolveHref(`/${path.replace(/^\/+/, "")}`);
  return target ? { routes: [{ name: "Tabs" }, { name: target.name, params: target.params }] } : undefined;
}

/** Navigate to a resolved target with full type safety. */
export function openResolvedTarget(
  navigation: TargetNavigator,
  target: ResolvedTarget | null,
) {
  if (!target) return;
  switch (target.name) {
    case "PostDetail":
      navigation.navigate("PostDetail", target.params);
      break;
    case "FeatureCircleDetail":
      navigation.navigate("FeatureCircleDetail", target.params);
      break;
    case "CircleDetail":
      navigation.navigate("CircleDetail", target.params);
      break;
    case "Profile":
      navigation.navigate("Profile", target.params);
      break;
    case "Conversation":
      navigation.navigate("Conversation", target.params);
      break;
    case "WorkflowDetail": navigation.navigate("WorkflowDetail", target.params); break;
    case "BadgeDetail": navigation.navigate("BadgeDetail", target.params); break;
    case "Safety": navigation.navigate("Safety", target.params); break;
    case "Tasks": navigation.navigate("Tasks"); break;
    case "Badges": navigation.navigate("Badges"); break;
    case "Verification": navigation.navigate("Verification"); break;
  }
}
