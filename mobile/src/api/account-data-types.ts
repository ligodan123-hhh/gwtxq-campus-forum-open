export type ExportStatus = "pending" | "processing" | "ready" | "expired" | "failed";
export type DeletionStatus = "pending" | "cancelled" | "held" | "processing" | "completed";
export type MediaRetentionPolicy = "keep" | "delete";
export type AccountDataStatus = {
  coolingDays: number;
  deletion: null | {
    id: string; status: DeletionStatus; mediaPolicy: MediaRetentionPolicy; requestedAt: string; dueAt: string;
    cancelledAt: string | null; processedAt: string | null; holdReason: string;
  };
  exports: {
    id: string; status: ExportStatus; requestedAt: string; readyAt: string | null;
    expiresAt: string | null; downloadedAt: string | null; failureCode: string | null; downloadUrl: string | null;
  }[];
};
export type AccountDataExport = { manifest: Record<string, unknown>; data: Record<string, unknown> };
export type DeletionInput = {
  action: "request" | "cancel";
  currentPassword: string;
  idempotencyKey: string;
  /** 注销时公开图片如何处置：keep=保留（默认），delete=从内容中移除并物理删除。 */
  mediaPolicy?: MediaRetentionPolicy;
};
