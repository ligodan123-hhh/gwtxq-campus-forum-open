import { resolve } from "node:path";

import { normalizeNextTypes } from "./normalize-next-types.mjs";
import { run, runNext } from "./local/process.mjs";

await runNext(["typegen"], process.env);
normalizeNextTypes();
await run(
  process.execPath,
  [resolve("node_modules/typescript/bin/tsc"), "--noEmit"],
  { env: process.env },
);
