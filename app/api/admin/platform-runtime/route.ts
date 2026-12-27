import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import {
  getPlatformRuntimeAdminResponse,
  rollbackPlatformRuntimeState,
  updatePlatformRuntimeState,
} from "@/lib/server/platform-runtime";

const updateSchema = z
  .object({
    operation: z.literal("update").optional(),
    mode: z.enum(["normal", "maintenance", "read_only"]),
    reason: z.string().trim().min(8).max(300),
    announcement: z.string().trim().max(500),
    expectedRecoveryAt: z.string().nullable().optional(),
    expectedVersion: z.number().int().positive(),
    idempotencyKey: z.string().uuid(),
  })
  .superRefine((input, context) => {
    if (input.mode !== "normal" && input.announcement.length < 4) {
      context.addIssue({
        code: "custom",
        path: ["announcement"],
        message: "受限模式需要填写面向用户的公告。",
      });
    }
    if (
      input.expectedRecoveryAt &&
      !Number.isFinite(Date.parse(input.expectedRecoveryAt))
    ) {
      context.addIssue({
        code: "custom",
        path: ["expectedRecoveryAt"],
        message: "预计恢复时间格式无效。",
      });
    }
  });

// 注意：normal 模式下也允许保留 announcement 字段，用于发布"全站公告"
// （非阻断式通知，仅展示在首页顶部）。受限模式仍强制要求公告 ≥ 4 字。

const rollbackSchema = z.object({
  operation: z.literal("rollback"),
  reason: z.string().trim().min(8).max(300),
  expectedVersion: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
});

const mutationSchema = z.union([updateSchema, rollbackSchema]);

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("platform.admin");
    return getPlatformRuntimeAdminResponse();
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requirePlatformCapability("platform.admin");
    const input = mutationSchema.parse(await request.json());
    if (input.operation === "rollback") {
      await rollbackPlatformRuntimeState({
        actorStaffId: viewer.staffAccount.id,
        reason: input.reason,
        expectedVersion: input.expectedVersion,
        idempotencyKey: input.idempotencyKey,
      });
      return getPlatformRuntimeAdminResponse();
    }
    await updatePlatformRuntimeState({
      mode: input.mode,
      reason: input.reason,
      announcement: input.announcement,
      expectedRecoveryAt:
        input.mode === "maintenance" && input.expectedRecoveryAt
          ? new Date(input.expectedRecoveryAt)
          : null,
      actorStaffId: viewer.staffAccount.id,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
    });
    return getPlatformRuntimeAdminResponse();
  });
}
