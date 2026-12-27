import { z } from "zod";
import { ApiError } from "@/lib/server/api-response";

const cursorSchema = z.object({
  createdAt: z.iso.datetime({ offset: true }).regex(/\.\d{1,6}(?:Z|[+-]\d{2}:\d{2})$|:\d{2}(?:Z|[+-]\d{2}:\d{2})$/),
  id: z.string().uuid(),
  v: z.literal(1).optional(),
  scope: z.string().min(1).max(160).optional(),
});
export type TimestampCursor = z.infer<typeof cursorSchema>;

/** Preserve the PostgreSQL timestamp string; JS Date truncates microseconds. */
export function encodeTimestampCursor(cursor: Pick<TimestampCursor, "createdAt" | "id">, scope?: string) {
  return Buffer.from(JSON.stringify({ ...cursor, ...(scope ? { v: 1, scope } : {}) })).toString("base64url");
}

/** Legacy {createdAt,id} cursors remain valid for released clients. */
export function decodeTimestampCursor(value: string | null, scope?: string): TimestampCursor | null {
  if (value === null) return null;
  try {
    if (!value || value.length > 1024) throw new Error("invalid");
    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value) throw new Error("invalid");
    const cursor = cursorSchema.parse(JSON.parse(decoded.toString("utf8")));
    if ((cursor.v !== undefined || cursor.scope !== undefined) && (cursor.v !== 1 || cursor.scope !== scope)) throw new Error("wrong_scope");
    return cursor;
  } catch {
    throw new ApiError(400, "invalid_cursor", "翻页位置无效，请刷新列表后重试。");
  }
}
