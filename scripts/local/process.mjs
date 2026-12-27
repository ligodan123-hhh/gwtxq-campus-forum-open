import { spawn, spawnSync } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { composePath, localEnvPath, projectRoot } from "./env.mjs";
import { normalizeNextTypes } from "../normalize-next-types.mjs";

const nextBin = fileURLToPath(
  new URL("../../node_modules/next/dist/bin/next", import.meta.url),
);
const drizzleBin = resolve(projectRoot, "node_modules/drizzle-kit/bin.cjs");
const tsxBin = resolve(projectRoot, "node_modules/tsx/dist/cli.mjs");
const playwrightBin = resolve(
  projectRoot,
  "node_modules/@playwright/test/cli.js",
);

export function run(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: projectRoot,
      env: options.env || process.env,
      shell: false,
      stdio: options.stdio || "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (signal) {
        reject(new Error(`${command} exited with signal ${signal}.`));
      } else if (code !== 0) {
        reject(new Error(`${command} exited with code ${code}.`));
      } else {
        resolvePromise();
      }
    });
  });
}

export function isTransientNextTypeFileLock(output) {
  return (
    /next-env\.d\.ts/i.test(output) &&
    /UNKNOWN|EBUSY|EPERM|EACCES|Unexpected error while generating route types/i.test(
      output,
    )
  );
}

function runWithTee(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: projectRoot,
      env: options.env || process.env,
      shell: false,
      stdio: ["inherit", "pipe", "pipe"],
    });
    let output = "";
    const append = (chunk, stream) => {
      const text = chunk.toString();
      output = `${output}${text}`.slice(-200_000);
      stream.write(chunk);
    };
    child.stdout.on("data", (chunk) => append(chunk, process.stdout));
    child.stderr.on("data", (chunk) => append(chunk, process.stderr));
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      resolvePromise({ code, signal, output });
    });
  });
}

async function runNextWithTypeFileRetry(args, env) {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await runWithTee(process.execPath, [nextBin, ...args], {
      env,
    });
    if (result.signal) {
      throw new Error(
        `${process.execPath} exited with signal ${result.signal}.`,
      );
    }
    if (result.code === 0) return;
    const retryable = isTransientNextTypeFileLock(result.output);
    if (!retryable || attempt === maxAttempts) {
      throw new Error(`${process.execPath} exited with code ${result.code}.`);
    }
    console.warn(
      `Next.js could not open next-env.d.ts on Windows; retrying ${args[0]} (${attempt + 1}/${maxAttempts}).`,
    );
    normalizeNextTypes();
    await new Promise((resolvePromise) =>
      setTimeout(resolvePromise, 350 * attempt),
    );
  }
}

export function runCapture(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    env: options.env || process.env,
    encoding: "utf8",
    shell: false,
    timeout: options.timeout || 10_000,
  });
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: result.stdout?.trim() || "",
    stderr: result.stderr?.trim() || "",
    error: result.error,
  };
}

export function runDockerCompose(args, env) {
  return run(
    "docker",
    ["compose", "--env-file", localEnvPath, "-f", composePath, ...args],
    { env },
  );
}

export function runNext(args, env) {
  if (args[0] === "build" || args[0] === "typegen") {
    return runNextWithTypeFileRetry(args, env);
  }
  return run(process.execPath, [nextBin, ...args], { env });
}

export function runDrizzle(args, env) {
  return run(process.execPath, [drizzleBin, ...args], { env });
}

export function runTsx(file, args, env) {
  return run(process.execPath, [tsxBin, file, ...args], { env });
}

export function runPlaywright(args, env) {
  return run(process.execPath, [playwrightBin, ...args], { env });
}

export function dockerBinaryExport(args, outputPath, env) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("docker", args, {
      cwd: projectRoot,
      env,
      shell: false,
      stdio: ["ignore", "pipe", "inherit"],
    });
    const output = createWriteStream(outputPath, { flags: "wx" });
    child.stdout.pipe(output);
    child.on("error", reject);
    output.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) reject(new Error(`pg_dump exited with code ${code}.`));
      else output.on("close", resolvePromise);
    });
  });
}

export function dockerBinaryImport(args, inputPath, env) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("docker", args, {
      cwd: projectRoot,
      env,
      shell: false,
      stdio: ["pipe", "inherit", "inherit"],
    });
    createReadStream(inputPath).pipe(child.stdin);
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) reject(new Error(`pg_restore exited with code ${code}.`));
      else resolvePromise();
    });
  });
}
