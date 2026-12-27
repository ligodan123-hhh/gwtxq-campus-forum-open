export const ADMIN_LIST_DEFAULT_PAGE_SIZE = 20;
export const ADMIN_LIST_MAX_PAGE_SIZE = 50;
export const ADMIN_LIST_UI_PAGE_SIZE = 8;
export const ADMIN_LIST_MAX_OFFSET = 10_000;

export type AdminListPage<T> = {
  items: T[];
  nextCursor: string | null;
};

export function parseAdminListPagination(search: URLSearchParams) {
  const requestedLimit = Number.parseInt(search.get("limit") ?? "", 10);
  const requestedOffset = Number.parseInt(search.get("cursor") ?? "", 10);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(requestedLimit, 1), ADMIN_LIST_MAX_PAGE_SIZE)
    : ADMIN_LIST_DEFAULT_PAGE_SIZE;
  const offset = Number.isFinite(requestedOffset)
    ? Math.min(Math.max(requestedOffset, 0), ADMIN_LIST_MAX_OFFSET)
    : 0;
  return { limit, offset };
}

export function createAdminListPage<T>(
  rows: T[],
  offset: number,
  limit: number,
): AdminListPage<T> {
  return {
    items: rows.slice(0, limit),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
  };
}

export function flattenAdminListPages<T>(
  pages: Array<AdminListPage<T>> | undefined,
  keyOf: (item: T) => string,
) {
  const items = new Map<string, T>();
  for (const page of pages ?? []) {
    for (const item of page.items) items.set(keyOf(item), item);
  }
  return [...items.values()];
}
