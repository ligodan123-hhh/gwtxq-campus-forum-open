import { z } from "zod";

import { CIRCUIT_BREAKER_KEYS } from "@/lib/circuit-breakers";
import { ApiError, withApi } from "@/lib/server/api-response";
import {
  listCircuitBreakers,
  setCircuitBreaker,
} from "@/lib/server/circuit-breakers";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  key: z.enum(CIRCUIT_BREAKER_KEYS),
  blocked: z.boolean(),
  reason: z.string().trim().min(8).max(300),
  expectedVersion: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
});

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("platform.admin");
    return { items: await listCircuitBreakers() };
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("platform.admin");
    const input = schema.parse(await request.json());
    try {
      const items = await setCircuitBreaker({
        key: input.key,
        blocked: input.blocked,
        reason: input.reason,
        actorStaffId: staff.staffAccount.id,
        expectedVersion: input.expectedVersion,
        idempotencyKey: input.idempotencyKey,
      });
      return { items };
    } catch (error) {
      if (error instanceof Error && error.message === "circuit_breaker_version_conflict") {
        throw new ApiError(409, "circuit_breaker_version_conflict", "开关已被其他管理员修改，请刷新后重试。");
      }
      throw error;
    }
  });
}
