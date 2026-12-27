import { readdirSync } from "node:fs";
import { resolve } from "node:path";

export function expectedApplicationMigrationCount(cwd = process.cwd()) {
  return readdirSync(resolve(cwd, "drizzle")).filter((item) =>
    /^\d{4}_.+\.sql$/.test(item),
  ).length;
}

/**
 * Production migrations are additive and are never rolled back with an
 * application release. A rollback build is therefore compatible when the
 * database contains every migration that build knows about, even if a newer
 * release has already added more migrations.
 */
export function migrationSetSupportsApplication(input: {
  applied: number;
  expected: number;
}) {
  return input.applied >= input.expected;
}
