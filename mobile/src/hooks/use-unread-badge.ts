import { useUnreadSummary } from "./queries";

/**
 * Unread badge for the Messages tab.
 *
 * Backed by the lightweight `/api/me/unread` summary (counts only) rather than
 * the full conversation + notification lists, so the badge stays cheap and does
 * not pull paginated inboxes just to paint a number. Refetches on app
 * foreground and honours the query's stale window — never a fixed poll.
 */
export function useUnreadBadge() {
  const summary = useUnreadSummary();
  return summary.data?.total ?? 0;
}
