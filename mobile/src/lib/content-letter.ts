import type { ContentViewModel } from "@/api/types";

/**
 * 树洞内容在 Web 端用深色「信笺」（`bg-letter`）呈现。
 * App 早期没有同步这个形态，导致同一篇树洞在网页是黑卡、在 App 是白卡。
 * 这里作为双端唯一判定：只认树洞，普通匿名日常帖仍然用普通白卡（与 Web 一致）。
 */
export function isLetterContent(post: Pick<ContentViewModel, "kind" | "featureType">): boolean {
  return post.featureType === "treehole" || (post.kind as string) === "treehole";
}

/** 信笺卡片上的正文/次要文字颜色（与 Web 的 --letter-foreground 对齐）。 */
export const LETTER_SURFACE = {
  border: "rgba(228, 233, 241, 0.14)",
  raised: "rgba(255, 255, 255, 0.10)",
  raisedStrong: "rgba(255, 255, 255, 0.16)",
} as const;
