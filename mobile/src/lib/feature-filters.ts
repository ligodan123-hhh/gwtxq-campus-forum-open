import { normalizeBuddyCategory } from "../../../lib/campus-real-life";

type FeatureFilterPost = { contentId: string; title: string; summary: string; body?: string; featureData?: Record<string, unknown> | null; createdAt: string; tags: string[]; status?: string; interaction: { commentCount: number; likeCount: number } };
export function nativeLostSide(post: Pick<FeatureFilterPost, "featureData" | "title" | "summary" | "body">): "lost" | "found" {
  const data = post.featureData ?? {};
  if (data.kind === "found" || data.kind === "lost") return data.kind;
  const legacy = data.lostType ?? data.side;
  if (typeof legacy === "string" && legacy.trim()) return ["我捡到", "招领", "found"].includes(legacy.trim()) ? "found" : "lost";
  return /捡到|拾到|招领|已拾/.test(`${post.title} ${post.summary} ${post.body ?? ""}`) ? "found" : "lost";
}

function price(post: FeatureFilterPost) {
  const value = post.featureData?.price;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value !== "string") return Infinity;
  const parsed = value.trim().match(/^[¥￥]?\s*(\d+(?:\.\d+)?)\s*(?:元)?$/);
  return parsed ? Number(parsed[1]) : Infinity;
}

function nearlyNew(post: FeatureFilterPost) {
  const condition = String(post.featureData?.condition ?? "").trim();
  if (/^(?:全新(?:未拆封|未使用)?|九九新|九成新|九五新|九五成新)$/.test(condition)) return true;
  const match = condition.match(/^(\d+(?:\.\d+)?)\s*(成新|新|%)$/);
  if (!match) return false;
  const value = Number(match[1]);
  return match[2] === "成新" ? value >= 9 && value <= 10 : value >= 90 && value <= 100;
}

/** Every filter operates on the currently loaded API pages, preserving source rows. */
export function filterNativeFeaturePosts<T extends FeatureFilterPost>(items: T[], type: string, label: string): T[] {
  if (label === "全部") return items;
  if (label === "最新") return [...items].sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  if (type === "market") {
    if (label === "价格优先") return [...items].sort((a, b) => price(a) - price(b));
    if (label === "九成新+") return items.filter(nearlyNew);
  }
  if (type === "buddy") return items.filter(post => {
    const category = post.featureData?.buddyType ?? post.featureData?.category;
    return typeof category === "string" && Boolean(category.trim()) && normalizeBuddyCategory(category) === label;
  });
  if (type === "errand") return items.filter(post => post.status === ({ "待接单": "active", "进行中": "in_progress", "已完成": "completed" } as Record<string, string>)[label]);
  if (type === "lost") return items.filter(post => nativeLostSide(post) === (label === "我捡到" ? "found" : "lost"));
  if (type === "skills") return items.filter(post => {
    const category = post.featureData?.skillCategory ?? post.featureData?.category;
    return typeof category === "string" && category.includes(label) || post.tags.some(tag => tag.includes(label));
  });
  if (type === "treehole" && label === "最热") return [...items].sort((a, b) => b.interaction.commentCount + b.interaction.likeCount - a.interaction.commentCount - a.interaction.likeCount);
  return items;
}
