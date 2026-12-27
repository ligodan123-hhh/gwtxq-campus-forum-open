import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
export const localEnvPath = resolve(projectRoot, ".env.local.postgres");
export const composePath = resolve(projectRoot, "docker-compose.local.yml");

function parseEnv(source) {
  const result = {};
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function localSecret(length = 24) {
  return randomBytes(length).toString("base64url");
}

export function initializeLocalEnv() {
  if (existsSync(localEnvPath)) return false;
  const content = [
    "# Generated for this machine. This file is ignored by Git.",
    "APP_ENV=local",
    "APP_DATA_MODE=database",
    "APP_DB_DRIVER=postgres",
    "PAYMENT_MODE=mock",
    "LOCAL_POSTGRES_HOST=127.0.0.1",
    "LOCAL_POSTGRES_PORT=55432",
    "LOCAL_POSTGRES_DATABASE=gdufs_local",
    "LOCAL_POSTGRES_USER=gdufs",
    `LOCAL_POSTGRES_PASSWORD=${localSecret()}`,
    `LOCAL_SEED_PASSWORD=${localSecret(18)}`,
    "ALLOW_MOCK_PAYMENT=true",
    "E2E_TEST_MODE=false",
    "",
  ].join("\n");
  writeFileSync(localEnvPath, content, {
    encoding: "utf8",
    flag: "wx",
  });
  return true;
}

export function readLocalEnv({ required = true } = {}) {
  if (!existsSync(localEnvPath)) {
    if (required) {
      throw new Error(
        "Missing .env.local.postgres. Run `pnpm local:up` to create it safely.",
      );
    }
    return {};
  }
  return parseEnv(readFileSync(localEnvPath, "utf8"));
}

export function buildLocalEnvironment({
  test = false,
  create = false,
} = {}) {
  if (create) initializeLocalEnv();
  const fileEnv = readLocalEnv();
  const read = (key, fallback) =>
    process.env[key] || fileEnv[key] || fallback;

  const host = read("LOCAL_POSTGRES_HOST", "127.0.0.1");
  const port = read("LOCAL_POSTGRES_PORT", "55432");
  const user = read("LOCAL_POSTGRES_USER", "gdufs");
  const password = read("LOCAL_POSTGRES_PASSWORD", "");
  const database = test
    ? "gdufs_local_test"
    : read("LOCAL_POSTGRES_DATABASE", "gdufs_local");
  const e2eTestMode = test || process.env.E2E_TEST_MODE === "true";

  if (!password) {
    throw new Error(
      "LOCAL_POSTGRES_PASSWORD is missing from .env.local.postgres.",
    );
  }

  const url = new URL("postgresql://localhost");
  url.username = user;
  url.password = password;
  url.hostname = host;
  url.port = port;
  url.pathname = `/${database}`;

  return {
    ...process.env,
    ...fileEnv,
    APP_ENV: e2eTestMode ? "local-test" : "local",
    APP_DATA_MODE: "database",
    APP_DB_DRIVER: "postgres",
    NEXT_PUBLIC_RUNTIME_ENV: "local",
    PAYMENT_MODE: read("PAYMENT_MODE", "mock"),
    ALLOW_MOCK_PAYMENT: read("ALLOW_MOCK_PAYMENT", "true"),
    E2E_TEST_MODE: e2eTestMode ? "true" : "false",
    DATABASE_URL: url.toString(),
    TEST_DATABASE_URL: e2eTestMode ? url.toString() : "",
  };
}

export function redactedLocalSummary(env) {
  const parsed = new URL(env.DATABASE_URL);
  return {
    appEnv: env.APP_ENV,
    dataMode: env.APP_DATA_MODE,
    driver: env.APP_DB_DRIVER,
    host: parsed.hostname,
    port: parsed.port,
    database: parsed.pathname.slice(1),
    paymentMode: env.PAYMENT_MODE,
  };
}
