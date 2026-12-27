const PUBLIC_COMMUNITY_PATHS = new Set([
  "/community-guidelines",
  "/download",
  "/forgot-password",
  "/help/student-verification",
  "/login",
  "/maintenance",
  "/minor-notice",
  "/offline",
  "/privacy",
  "/register",
  "/terms",
  "/verify-email",
]);

export function isAdminPortalPath(pathname: string) {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function isLocalQaPath(pathname: string) {
  return pathname === "/qa" || pathname.startsWith("/qa/");
}

export function isPublicCommunityPath(pathname: string) {
  return PUBLIC_COMMUNITY_PATHS.has(pathname) || isLocalQaPath(pathname);
}

export function isCommunityAuthEntry(pathname: string) {
  return pathname === "/login" || pathname === "/register";
}

export function safeCommunityReturnPath(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const parsed = new URL(value, "https://community.invalid");
    if (parsed.origin !== "https://community.invalid") return "/";
    if (isAdminPortalPath(parsed.pathname) || isPublicCommunityPath(parsed.pathname)) {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}
