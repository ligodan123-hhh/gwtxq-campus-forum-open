import { and, desc, eq, inArray } from "drizzle-orm";

import {
  affectedFeaturesForMode,
  PLATFORM_RUNTIME_MODES,
  platformRuntimeModeLabels,
  type PlatformRuntimeAdminResponse,
  type PlatformRuntimeHistoryItem,
  type PlatformRuntimeMode,
  type PlatformRuntimeViewModel,
} from "@/lib/platform-runtime";
import { ApiError } from "@/lib/server/api-response";
import { getRegistrationMode, isRegistrationOpen } from "@/lib/runtime-config";
import { circuitBreakerForRequest } from "@/lib/circuit-breakers";
import { isCircuitBreakerBlocked } from "@/lib/server/circuit-breakers";
import { getDatabase, isDatabaseConfigured } from "@/lib/server/db/client";
import {
  platformAuditLogs,
  platformRuntimeSettings,
  profiles,
  staffAccounts,
} from "@/lib/server/db/schema";

const RUNTIME_ID = "global";
const CACHE_TTL_MS = 1_000;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const MAINTENANCE_PAGE_ALLOWLIST = new Set([
  "/maintenance",
  "/login",
  "/forgot-password",
  "/verify-email",
]);
const MAINTENANCE_AUTH_API_ALLOWLIST = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/session",
  "/api/auth/resend",
  "/api/auth/reset",
  "/api/auth/verify",
  "/api/auth/change-password",
]);
const PLATFORM_WRITE_ALLOWLIST = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/resend",
  "/api/auth/reset",
  "/api/auth/verify",
  "/api/auth/change-password",
]);

let runtimeCache:
  | {
      expiresAt: number;
      value: PlatformRuntimeViewModel;
    }
  | undefined;

// The global runtime row is created once by migrations/seed and only changed
// through admin writes. Tracking "ensured" per process avoids issuing an
// INSERT ... ON CONFLICT DO NOTHING write on every request/read path.
let runtimeRowEnsured = false;

function modeFromMetadata(value: unknown): PlatformRuntimeMode {
  return PLATFORM_RUNTIME_MODES.includes(value as PlatformRuntimeMode)
    ? (value as PlatformRuntimeMode)
    : "normal";
}

function textFromMetadata(value: unknown) {
  return typeof value === "string" ? value : "";
}

function nullableTextFromMetadata(value: unknown) {
  return typeof value === "string" && value ? value : null;
}

function fallbackRuntimeState(): PlatformRuntimeViewModel {
  return {
    mode: "normal",
    statusLabel: platformRuntimeModeLabels.normal,
    reason: "",
    announcement: "",
    expectedRecoveryAt: null,
    version: 1,
    updatedAt: new Date(0).toISOString(),
    updatedBy: null,
    affectedFeatures: [],
  };
}

async function ensurePlatformRuntimeState() {
  if (runtimeRowEnsured) return;
  await getDatabase()
    .insert(platformRuntimeSettings)
    .values({ id: RUNTIME_ID })
    .onConflictDoNothing();
  runtimeRowEnsured = true;
}

export function invalidatePlatformRuntimeCache() {
  runtimeCache = undefined;
}

export function isMaintenancePageAllowed(pathname: string) {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    MAINTENANCE_PAGE_ALLOWLIST.has(pathname)
  );
}

function isMaintenanceApiAllowed(pathname: string) {
  return (
    pathname === "/api/health" ||
    pathname === "/api/app/runtime" ||
    pathname === "/api/app/bootstrap" ||
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/api/internal/") ||
    MAINTENANCE_AUTH_API_ALLOWLIST.has(pathname)
  );
}

function isPlatformWriteAllowed(pathname: string) {
  return (
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/api/internal/") ||
    PLATFORM_WRITE_ALLOWLIST.has(pathname)
  );
}

export async function getPlatformRuntimeState(options?: {
  fresh?: boolean;
}): Promise<PlatformRuntimeViewModel> {
  if (!isDatabaseConfigured()) return fallbackRuntimeState();
  if (
    !options?.fresh &&
    runtimeCache &&
    runtimeCache.expiresAt > Date.now()
  ) {
    return runtimeCache.value;
  }

  if (!runtimeRowEnsured) await ensurePlatformRuntimeState();
  let [row] = await getDatabase()
    .select({
      item: platformRuntimeSettings,
      legacyActor: profiles,
      staffActor: staffAccounts,
    })
    .from(platformRuntimeSettings)
    .leftJoin(profiles, eq(profiles.userId, platformRuntimeSettings.updatedBy))
    .leftJoin(
      staffAccounts,
      eq(staffAccounts.id, platformRuntimeSettings.updatedByStaffId),
    )
    .where(eq(platformRuntimeSettings.id, RUNTIME_ID))
    .limit(1);
  if (!row) {
    // Defensive: row may have been dropped by a local staging DB reset.
    runtimeRowEnsured = false;
    await ensurePlatformRuntimeState();
    const [retry] = await getDatabase()
      .select({
        item: platformRuntimeSettings,
        legacyActor: profiles,
        staffActor: staffAccounts,
      })
      .from(platformRuntimeSettings)
      .leftJoin(profiles, eq(profiles.userId, platformRuntimeSettings.updatedBy))
      .leftJoin(
        staffAccounts,
        eq(staffAccounts.id, platformRuntimeSettings.updatedByStaffId),
      )
      .where(eq(platformRuntimeSettings.id, RUNTIME_ID))
      .limit(1);
    if (!retry) return fallbackRuntimeState();
    row = retry;
  }

  const value: PlatformRuntimeViewModel = {
    mode: row.item.mode,
    statusLabel: platformRuntimeModeLabels[row.item.mode],
    reason: row.item.reason,
    announcement: row.item.announcement,
    expectedRecoveryAt: row.item.expectedRecoveryAt?.toISOString() ?? null,
    version: row.item.version,
    updatedAt: row.item.updatedAt.toISOString(),
    updatedBy:
      row.item.updatedByStaffId && row.staffActor
        ? {
            id: row.item.updatedByStaffId,
            nickname: row.staffActor.displayName,
          }
        : row.item.updatedBy && row.legacyActor
          ? { id: row.item.updatedBy, nickname: row.legacyActor.nickname }
          : null,
    affectedFeatures: affectedFeaturesForMode(row.item.mode),
  };
  runtimeCache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  return value;
}

export async function assertPlatformRuntimeAllowsApiRequest(input: {
  pathname: string;
  method: string;
}) {
  if (!isDatabaseConfigured() || !input.pathname.startsWith("/api/")) return;
  if (input.pathname === "/api/health") return;

  const runtime = await getPlatformRuntimeState();
  if (runtime.mode === "maintenance" && !isMaintenanceApiAllowed(input.pathname)) {
    throw new ApiError(
      503,
      "platform_maintenance",
      runtime.announcement || "平台正在维护，请稍后再试。",
      {
        expectedRecoveryAt: runtime.expectedRecoveryAt,
        recoveryPath: "/admin?section=flags",
      },
    );
  }
  if (
    runtime.mode === "read_only" &&
    !SAFE_METHODS.has(input.method) &&
    !isPlatformWriteAllowed(input.pathname)
  ) {
    throw new ApiError(
      423,
      "platform_read_only",
      runtime.announcement ||
        runtime.reason ||
        "平台当前为只读模式，你仍可浏览，暂时不能提交修改。",
      { recoveryPath: "/admin?section=flags" },
    );
  }
  if (!isPlatformWriteAllowed(input.pathname)) {
    const breaker = circuitBreakerForRequest(input.pathname, input.method);
    if (breaker && (await isCircuitBreakerBlocked(breaker))) {
      throw new ApiError(
        423,
        "capability_temporarily_paused",
        "该功能已被平台临时暂停，请稍后再试。",
        { breaker, recoveryPath: "/admin?section=flags" },
      );
    }
  }
}

export async function updatePlatformRuntimeState(input: {
  mode: PlatformRuntimeMode;
  reason: string;
  announcement: string;
  expectedRecoveryAt: Date | null;
  actorStaffId: string;
  expectedVersion: number;
  idempotencyKey: string;
}) {
  return writePlatformRuntimeState({
    mode: input.mode,
    stateReason: input.reason,
    auditReason: input.reason,
    announcement: input.announcement,
    expectedRecoveryAt: input.expectedRecoveryAt,
    actorStaffId: input.actorStaffId,
    expectedVersion: input.expectedVersion,
    idempotencyKey: input.idempotencyKey,
    auditAction: "platform_runtime.updated",
  });
}

async function writePlatformRuntimeState(input: {
  mode: PlatformRuntimeMode;
  stateReason: string;
  auditReason: string;
  announcement: string;
  expectedRecoveryAt: Date | null;
  actorStaffId: string;
  expectedVersion: number;
  idempotencyKey: string;
  auditAction:
    | "platform_runtime.updated"
    | "platform_runtime.rolled_back";
}) {
  await ensurePlatformRuntimeState();
  const db = getDatabase();
  await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(platformRuntimeSettings)
      .where(eq(platformRuntimeSettings.id, RUNTIME_ID))
      .limit(1);
    if (!current) {
      throw new ApiError(
        409,
        "platform_runtime_missing",
        "平台运行状态尚未初始化，请刷新后重试。",
      );
    }
    if (current.lastIdempotencyKey === input.idempotencyKey) return;
    if (current.version !== input.expectedVersion) {
      throw new ApiError(
        409,
        "platform_runtime_version_conflict",
        "平台状态已被其他管理员修改，请刷新后重试。",
      );
    }

    const now = new Date();
    const [updated] = await tx
      .update(platformRuntimeSettings)
      .set({
        mode: input.mode,
        reason: input.stateReason,
        announcement: input.announcement,
        expectedRecoveryAt: input.expectedRecoveryAt,
        version: current.version + 1,
        lastIdempotencyKey: input.idempotencyKey,
        updatedBy: null,
        updatedByStaffId: input.actorStaffId,
        updatedAt: now,
      })
      .where(
        and(
          eq(platformRuntimeSettings.id, RUNTIME_ID),
          eq(platformRuntimeSettings.version, input.expectedVersion),
        ),
      )
      .returning({ version: platformRuntimeSettings.version });
    if (!updated) {
      throw new ApiError(
        409,
        "platform_runtime_version_conflict",
        "平台状态已被其他管理员修改，请刷新后重试。",
      );
    }

    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "platform.admin",
      action: input.auditAction,
      scopeType: "global",
      targetType: "platform_runtime",
      targetId: RUNTIME_ID,
      idempotencyKey: input.idempotencyKey,
      reason: input.auditReason,
      metadata: {
        beforeMode: current.mode,
        afterMode: input.mode,
        beforeReason: current.reason,
        afterReason: input.stateReason,
        beforeAnnouncement: current.announcement,
        afterAnnouncement: input.announcement,
        beforeExpectedRecoveryAt:
          current.expectedRecoveryAt?.toISOString() ?? null,
        afterExpectedRecoveryAt:
          input.expectedRecoveryAt?.toISOString() ?? null,
        beforeVersion: current.version,
        afterVersion: current.version + 1,
      },
    });
  });
  invalidatePlatformRuntimeCache();
  return getPlatformRuntimeState({ fresh: true });
}

export async function rollbackPlatformRuntimeState(input: {
  actorStaffId: string;
  reason: string;
  expectedVersion: number;
  idempotencyKey: string;
}) {
  const [previous] = await listPlatformRuntimeHistory(1);
  if (!previous) {
    throw new ApiError(
      409,
      "platform_runtime_no_rollback",
      "当前没有可回滚的平台状态记录。",
    );
  }

  return writePlatformRuntimeState({
    mode: previous.beforeMode,
    stateReason: previous.beforeReason,
    auditReason: input.reason,
    announcement: previous.beforeAnnouncement,
    expectedRecoveryAt: previous.beforeExpectedRecoveryAt
      ? new Date(previous.beforeExpectedRecoveryAt)
      : null,
    actorStaffId: input.actorStaffId,
    expectedVersion: input.expectedVersion,
    idempotencyKey: input.idempotencyKey,
    auditAction: "platform_runtime.rolled_back",
  });
}

export async function listPlatformRuntimeHistory(
  limit = 12,
): Promise<PlatformRuntimeHistoryItem[]> {
  const rows = await getDatabase()
    .select({
      item: platformAuditLogs,
      legacyActor: profiles,
      staffActor: staffAccounts,
    })
    .from(platformAuditLogs)
    .leftJoin(profiles, eq(profiles.userId, platformAuditLogs.actorId))
    .leftJoin(
      staffAccounts,
      eq(staffAccounts.id, platformAuditLogs.actorStaffId),
    )
    .where(
      and(
        eq(platformAuditLogs.targetType, "platform_runtime"),
        eq(platformAuditLogs.targetId, RUNTIME_ID),
        inArray(platformAuditLogs.action, [
          "platform_runtime.updated",
          "platform_runtime.rolled_back",
        ]),
      ),
    )
    .orderBy(desc(platformAuditLogs.createdAt), desc(platformAuditLogs.id))
    .limit(Math.min(Math.max(limit, 1), 50));

  return rows.map(({ item, legacyActor, staffActor }) => ({
    id: item.id,
    action:
      item.action === "platform_runtime.rolled_back"
        ? "platform_runtime.rolled_back"
        : "platform_runtime.updated",
    actor: staffActor
      ? { id: staffActor.id, nickname: staffActor.displayName }
      : legacyActor
        ? { id: legacyActor.userId, nickname: legacyActor.nickname }
        : { id: "system", nickname: "系统" },
    reason: item.reason,
    beforeMode: modeFromMetadata(item.metadata.beforeMode),
    afterMode: modeFromMetadata(item.metadata.afterMode),
    beforeReason: textFromMetadata(item.metadata.beforeReason),
    afterReason: textFromMetadata(item.metadata.afterReason),
    beforeAnnouncement: textFromMetadata(item.metadata.beforeAnnouncement),
    afterAnnouncement: textFromMetadata(item.metadata.afterAnnouncement),
    beforeExpectedRecoveryAt: nullableTextFromMetadata(
      item.metadata.beforeExpectedRecoveryAt,
    ),
    afterExpectedRecoveryAt: nullableTextFromMetadata(
      item.metadata.afterExpectedRecoveryAt,
    ),
    createdAt: item.createdAt.toISOString(),
  }));
}

export async function getPlatformRuntimeAdminResponse(): Promise<PlatformRuntimeAdminResponse> {
  const [state, history] = await Promise.all([
    getPlatformRuntimeState({ fresh: true }),
    listPlatformRuntimeHistory(),
  ]);
  return {
    state,
    history,
    registration: {
      mode: getRegistrationMode(),
      open: isRegistrationOpen(),
    },
  };
}

export async function resetPlatformRuntimeForLocalTest() {
  if (!["local", "local-test"].includes(process.env.APP_ENV ?? "")) {
    throw new Error("Platform runtime reset is restricted to local environments.");
  }
  await ensurePlatformRuntimeState();
  await getDatabase()
    .update(platformRuntimeSettings)
    .set({
      mode: "normal",
      reason: "",
      announcement: "",
      expectedRecoveryAt: null,
      version: 1,
      lastIdempotencyKey: null,
      updatedBy: null,
      updatedAt: new Date(),
    })
    .where(eq(platformRuntimeSettings.id, RUNTIME_ID));
  invalidatePlatformRuntimeCache();
}
