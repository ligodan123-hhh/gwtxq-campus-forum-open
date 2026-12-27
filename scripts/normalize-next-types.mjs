import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function readText(path) {
  return readFileSync(path, "utf8");
}

function writeText(path, content) {
  return writeFileSync(path, content, "utf8");
}

export function normalizeNextTypes(root = projectRoot) {
  // next-env.d.ts is generated and owned by Next.js. Keeping it out of this
  // normalizer avoids racing with Next's own dev/build/typegen process on
  // Windows. This helper only removes stale custom dist-dir references that
  // older development scripts may have appended to tsconfig.json.
  const tsconfigPath = resolve(root, "tsconfig.json");
  const tsconfig = JSON.parse(readText(tsconfigPath));
  const include = Array.isArray(tsconfig.include) ? tsconfig.include : [];
  const normalizedInclude = include.filter(
    (entry) => typeof entry !== "string" || !entry.startsWith(".next-"),
  );
  for (const entry of [".next/types/**/*.ts", ".next/dev/types/**/*.ts"]) {
    if (!normalizedInclude.includes(entry)) normalizedInclude.push(entry);
  }
  if (JSON.stringify(include) !== JSON.stringify(normalizedInclude)) {
    tsconfig.include = normalizedInclude;
    writeText(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  normalizeNextTypes();
}
