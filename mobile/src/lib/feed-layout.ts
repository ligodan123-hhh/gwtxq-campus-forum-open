import type { ContentViewModel } from "../api/types";

/** Shared with card rendering so balancing uses the same cover dimensions. */
export function estimateCoverHeight(post: ContentViewModel, cardWidth: number): number {
  const ref = post.bodyMedia?.[0] ?? post.media?.[0];
  if (ref?.publicUrl) {
    if (ref.width && ref.height && ref.width > 0) {
      return Math.max(110, Math.min(230, (cardWidth * ref.height) / ref.width));
    }
    return Math.round(cardWidth);
  }
  return 0;
}

export function buildWaterfallColumns(posts: ContentViewModel[], cardWidth: number): [ContentViewModel[], ContentViewModel[]] {
  const columns: [ContentViewModel[], ContentViewModel[]] = [[], []];
  const heights = [0, 0];
  for (const post of posts) {
    const index = heights[0] <= heights[1] ? 0 : 1;
    columns[index].push(post);
    heights[index] += estimateCoverHeight(post, cardWidth) + 78;
  }
  return columns;
}

export type WaterfallSection = {
  key: string;
  columns: [ContentViewModel[], ContentViewModel[]];
};

/** Bounded list items let FlatList unmount sections outside its render window. */
export function buildWaterfallSections(posts: ContentViewModel[], cardWidth: number, sectionSize = 12, hiddenIds: ReadonlySet<string> = new Set()): WaterfallSection[] {
  if (!Number.isFinite(cardWidth) || cardWidth <= 0 || !Number.isSafeInteger(sectionSize) || sectionSize <= 0) {
    throw new RangeError("Waterfall width and section size must be positive.");
  }
  const sections: WaterfallSection[] = [];
  for (let index = 0; index < posts.length; index += sectionSize) {
    const slice = posts.slice(index, index + sectionSize);
    // Assign boundaries and columns before hiding. Removing a card must not
    // change every later section key or remount the rest of a long feed.
    const columns = buildWaterfallColumns(slice, cardWidth).map(
      column => column.filter(post => !hiddenIds.has(post.feedId)),
    ) as WaterfallSection["columns"];
    if (columns.some(column => column.length)) {
      sections.push({ key: slice[0].feedId, columns });
    }
  }
  return sections;
}
