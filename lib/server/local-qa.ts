export function isLocalQaModeEnabled(requested = true) {
  if (!requested || process.env.NODE_ENV === "production") return false;
  return (
    process.env.ENABLE_LOCAL_QA === "true" &&
    ["local", "local-test", "test"].includes(process.env.APP_ENV ?? "")
  );
}
