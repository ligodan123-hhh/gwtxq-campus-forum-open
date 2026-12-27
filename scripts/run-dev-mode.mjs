import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const mode = process.argv[2];
const nextArgs = process.argv.slice(3);

if (mode !== "mock" && mode !== "database") {
  console.error("Usage: node scripts/run-dev-mode.mjs <mock|database>");
  process.exit(1);
}

const nextBin = fileURLToPath(
  new URL("../node_modules/next/dist/bin/next", import.meta.url),
);
const child = spawn(process.execPath, [nextBin, "dev", ...nextArgs], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    APP_DATA_MODE: mode,
    APP_DB_DRIVER: mode === "mock" ? "" : (process.env.APP_DB_DRIVER || "postgres"),
    NEXT_PUBLIC_RUNTIME_ENV: mode === "mock" ? "mock" : (process.env.NEXT_PUBLIC_RUNTIME_ENV || "local"),
    ...(mode === "mock"
      ? { DATABASE_URL: "", TEST_DATABASE_URL: "" }
      : {}),
  },
  shell: false,
  stdio: "inherit",
});

child.on("error", (error) => {
  console.error(`Unable to start Next.js: ${error.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
