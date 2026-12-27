import { neon, neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle as drizzleHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleWebSocket } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "@/lib/server/db/schema";

type NeonDatabase = ReturnType<typeof createNeonDatabase>;
type LocalSql = ReturnType<typeof postgres>;

const DEFAULT_NEON_TIMEOUT_MS = 15_000;

function neonTimeoutMs() {
  const configured = Number(process.env.NEON_REQUEST_TIMEOUT_MS);
  return Number.isFinite(configured) && configured >= 1_000
    ? Math.min(configured, 60_000)
    : DEFAULT_NEON_TIMEOUT_MS;
}

function configureNeonHttpTimeout() {
  if (neonConfig.fetchFunction) return;
  neonConfig.fetchFunction = (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ) => {
    const timeoutSignal = AbortSignal.timeout(neonTimeoutMs());
    const signal = init?.signal
      ? AbortSignal.any([init.signal, timeoutSignal])
      : timeoutSignal;
    return fetch(input, { ...init, signal });
  };
}

const globalDatabase = globalThis as typeof globalThis & {
  __gdufsLocalDatabase?: NeonDatabase;
  __gdufsLocalSql?: LocalSql;
  __gdufsNeonDatabase?: NeonDatabase;
  __gdufsNeonTransactionDatabase?: ReturnType<
    typeof createNeonTransactionDatabase
  >;
};

function connectionString() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is not configured.");
  return value;
}

function createNeonTransactionDatabase() {
  const timeout = neonTimeoutMs();
  const pool = new Pool({
    connectionString: connectionString(),
    connectionTimeoutMillis: timeout,
    query_timeout: timeout,
    statement_timeout: timeout,
    lock_timeout: timeout,
    idle_in_transaction_session_timeout: timeout,
    idleTimeoutMillis: 20_000,
  });
  return drizzleWebSocket({ client: pool, schema });
}

function getNeonTransactionDatabase() {
  globalDatabase.__gdufsNeonTransactionDatabase ??=
    createNeonTransactionDatabase();
  return globalDatabase.__gdufsNeonTransactionDatabase;
}

function createNeonDatabase() {
  configureNeonHttpTimeout();
  const database = drizzleHttp(neon(connectionString()), { schema });
  const transactionDatabase = getNeonTransactionDatabase();

  // HTTP keeps one-shot queries fast; callback transactions require WebSockets.
  database.transaction = transactionDatabase.transaction.bind(
    transactionDatabase,
  ) as unknown as typeof database.transaction;
  return database;
}

function createLocalDatabase() {
  globalDatabase.__gdufsLocalSql ??= postgres(connectionString(), {
    max: process.env.NODE_ENV === "development" ? 6 : 12,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
  });
  return drizzlePostgres(globalDatabase.__gdufsLocalSql, {
    schema,
  }) as unknown as NeonDatabase;
}

function usesLocalPostgres() {
  return process.env.APP_DB_DRIVER === "postgres";
}

export function isDatabaseConfigured() {
  return (
    Boolean(process.env.DATABASE_URL) &&
    process.env.APP_DATA_MODE === "database"
  );
}

export function getDatabase() {
  if (usesLocalPostgres()) {
    globalDatabase.__gdufsLocalDatabase ??= createLocalDatabase();
    return globalDatabase.__gdufsLocalDatabase;
  }
  globalDatabase.__gdufsNeonDatabase ??= createNeonDatabase();
  return globalDatabase.__gdufsNeonDatabase;
}

export async function withDatabaseRetry<T>(
  operation: () => PromiseLike<T>,
  attempts = 3,
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const cause =
        error && typeof error === "object" && "cause" in error
          ? String(error.cause)
          : "";
      const message = `${error instanceof Error ? error.message : String(error)} ${cause}`;
      const transient =
        /fetch failed|error connecting|econnreset|etimedout|timeout(?:error)?|operation was aborted|network|socket hang up/i.test(
          message,
        );
      if (!transient || attempt === attempts - 1) throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 200 * 2 ** attempt),
      );
    }
  }
  throw lastError;
}

export function withDatabaseReadRetry<T>(
  operation: () => PromiseLike<T>,
  attempts = 3,
) {
  return withDatabaseRetry(operation, attempts);
}

export type Database = ReturnType<typeof getDatabase>;
export type DatabaseTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];
