export function formatUnreadCount(count: number) {
  if (count <= 0) return "";
  return count >= 100 ? "99+" : String(count);
}
