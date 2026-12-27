import type { ModerationCaseViewModel } from "@/lib/moderation";
import { moderationCases } from "@/lib/server/db/schema";

export function toModerationCaseViewModel(
  item: typeof moderationCases.$inferSelect,
  options: { reportCount?: number; assignedToName?: string | null } = {},
): ModerationCaseViewModel {
  return {
    id: item.id,
    source: item.source,
    targetType: item.targetType,
    targetId: item.targetId,
    targetOwnerId: item.targetOwnerId,
    targetTitle: item.targetTitle,
    status: item.status,
    assignedTo: item.assignedStaffId ?? item.assignedTo,
    assignedToName: options.assignedToName ?? null,
    snapshot: {
      ...item.snapshot,
      title:
        typeof item.snapshot.title === "string"
          ? item.snapshot.title
          : item.targetTitle,
    },
    reportCount: options.reportCount ?? 0,
    version: item.version,
    firstReportedAt: item.firstReportedAt.toISOString(),
    lastReportedAt: item.lastReportedAt.toISOString(),
    resolvedAt: item.resolvedAt?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}
