const STORAGE_KEY = "gwtxq-client-instance-v1";
const VALID_ID = /^[a-zA-Z0-9_-]{16,80}$/;

export function getClientInstanceId() {
  if (typeof window === "undefined") return "";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY) ?? "";
    if (VALID_ID.test(stored)) return stored;
    const created = crypto.randomUUID();
    window.localStorage.setItem(STORAGE_KEY, created);
    return created;
  } catch {
    return "";
  }
}
