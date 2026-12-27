import { normalizeNextTypes } from "./normalize-next-types.mjs";
import { runNext } from "./local/process.mjs";

try {
  const bundler = process.env.NEXT_BUILD_BUNDLER;
  if (bundler && !["webpack", "turbopack"].includes(bundler)) {
    throw new Error("NEXT_BUILD_BUNDLER must be webpack or turbopack.");
  }
  await runNext(["build", ...(bundler ? [`--${bundler}`] : [])], process.env);
} finally {
  // Next rewrites this generated declaration for production type paths. Keep
  // the repository's canonical dev + build references stable after every run.
  normalizeNextTypes();
}
