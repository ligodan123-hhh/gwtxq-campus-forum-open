import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import {
  getProductionRuntimeConfigurationIssues,
  isProductionRuntime,
} from "@/lib/runtime-config";
import { getDatabase, isDatabaseConfigured } from "@/lib/server/db/client";
import {
  expectedApplicationMigrationCount,
  migrationSetSupportsApplication,
} from "@/lib/server/migration-readiness";
import { probeMalwareScanner, probeR2 } from "@/lib/server/r2";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CheckStatus = "passed" | "failed" | "not_applicable";

export async function GET() {
  const configurationIssues = getProductionRuntimeConfigurationIssues();
  let database: CheckStatus = "not_applicable";
  let migrations: CheckStatus = "not_applicable";
  let objectStorage: CheckStatus = "not_applicable";
  let uploadScanner: CheckStatus = "not_applicable";

  if (!configurationIssues.length && isDatabaseConfigured()) {
    try {
      const db = getDatabase();
      await db.execute(sql`select 1 as ok`);
      database = "passed";
      const result = await db.execute(
        sql`select count(*)::int as count from drizzle.__drizzle_migrations`,
      );
      const normalized = result as unknown as
        | { rows?: Array<{ count: number | string }> }
        | Array<{ count: number | string }>;
      const rows = Array.isArray(normalized) ? normalized : normalized.rows ?? [];
      const applied = Number(rows[0]?.count ?? 0);
      const expected = expectedApplicationMigrationCount();
      migrations = migrationSetSupportsApplication({ applied, expected })
        ? "passed"
        : "failed";
    } catch {
      database = "failed";
      migrations = "failed";
    }
    [objectStorage, uploadScanner] = await Promise.all([
      probeR2().then((value) => (value ? "passed" : "failed" as const)).catch(() => "failed" as const),
      probeMalwareScanner().then((value) => (value ? "passed" : "failed" as const)).catch(() => "failed" as const),
    ]);
  }

  const requiredChecks = [database, migrations, objectStorage, uploadScanner];
  const ready = configurationIssues.length === 0 &&
    (isProductionRuntime()
      ? requiredChecks.every((status) => status === "passed")
      : database !== "failed");
  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      checks: {
        runtimeConfiguration:
          configurationIssues.length === 0 ? "passed" : "failed",
        database,
        migrations,
        objectStorage,
        uploadScanner,
        release: process.env.APP_RELEASE ? "passed" : "failed",
      },
      checkedAt: new Date().toISOString(),
    },
    {
      status: ready ? 200 : 503,
      headers: {
        "cache-control": "no-store",
        ...(ready ? {} : { "retry-after": "30" }),
      },
    },
  );
}
