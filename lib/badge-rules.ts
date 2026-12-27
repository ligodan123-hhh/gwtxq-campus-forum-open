import { campusDateKey } from "@/lib/campus-time";

export type CircleCreationBadgeId =
  | "first-post"
  | "warm-commenter";

export type CircleCreationBadgeRequirement = {
  badgeId: CircleCreationBadgeId;
  name: string;
  description: string;
  requiredLevel: 1;
  threshold: number;
  unit: string;
};

export type CircleCreationBadgeProgress =
  CircleCreationBadgeRequirement & {
    current: number;
    currentLevel: 0 | 1;
    earned: boolean;
  };

/**
 * Circle creation deliberately uses visible badge milestones rather than an
 * unrelated hidden score. Every email-verified account can earn these badges;
 * the student identity check is applied only when the circle capability is
 * evaluated.
 */
export const CIRCLE_CREATION_BADGE_REQUIREMENTS = [
  {
    badgeId: "first-post",
    name: "初次发声",
    description: "成功发布 1 条内容",
    requiredLevel: 1,
    threshold: 1,
    unit: "条",
  },
  {
    badgeId: "warm-commenter",
    name: "友善互动",
    description: "认真回复其他同学 3 次",
    requiredLevel: 1,
    threshold: 3,
    unit: "次",
  },
] as const satisfies readonly CircleCreationBadgeRequirement[];

export type CircleCreationBadgeMetrics = {
  publishedPostCount: number;
  qualifiedCommentCount: number;
  meaningfulActivityDayCount?: number;
};

export function buildCircleCreationBadgeProgress(
  metrics: CircleCreationBadgeMetrics,
): CircleCreationBadgeProgress[] {
  const values: Record<CircleCreationBadgeId, number> = {
    "first-post": metrics.publishedPostCount,
    "warm-commenter": metrics.qualifiedCommentCount,
  };

  return CIRCLE_CREATION_BADGE_REQUIREMENTS.map((requirement) => {
    const current = Math.max(0, values[requirement.badgeId]);
    const earned = current >= requirement.threshold;
    return {
      ...requirement,
      current,
      currentLevel: earned ? 1 : 0,
      earned,
    };
  });
}

export type QualifiableComment = {
  body: string;
  createdAt: string | Date | null | undefined;
};

export function normalizeQualifiedCommentBody(body: string) {
  return body.trim().replace(/\s+/g, " ").toLocaleLowerCase("zh-CN");
}

export function isQualifiedCommentBody(body: string) {
  const normalized = normalizeQualifiedCommentBody(body);
  const meaningfulCharacters = normalized.match(/[\p{L}\p{N}]/gu) ?? [];
  return meaningfulCharacters.length >= 2;
}

function dateKey(value: string | Date | null | undefined) {
  if (!value) return null;
  return campusDateKey(value);
}

/**
 * Count meaningful replies with a small anti-spam boundary: repeated text is
 * counted once per day and at most five distinct replies count each day.
 */
export function countQualifiedComments(rows: QualifiableComment[]) {
  const perDay = new Map<string, Set<string>>();
  for (const row of rows) {
    const normalized = normalizeQualifiedCommentBody(row.body);
    if (!isQualifiedCommentBody(normalized)) continue;
    const day = dateKey(row.createdAt);
    if (!day) continue;
    const values = perDay.get(day) ?? new Set<string>();
    if (values.size < 5) values.add(normalized);
    perDay.set(day, values);
  }
  return [...perDay.values()].reduce((sum, values) => sum + values.size, 0);
}

export function countMeaningfulActivityDays(
  postDates: Array<string | Date | null | undefined>,
  commentDates: Array<string | Date | null | undefined>,
) {
  return new Set(
    [...postDates, ...commentDates]
      .map(dateKey)
      .filter((day): day is string => Boolean(day)),
  ).size;
}
