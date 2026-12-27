import { sql, type DriverValueEncoder } from "drizzle-orm";

type TimestampEncoder = DriverValueEncoder<Date, unknown>;

export function timestampParam(value: Date, encoder: TimestampEncoder) {
  if (!Number.isFinite(value.getTime())) {
    throw new TypeError("Database timestamp must be a valid Date.");
  }

  // Raw SQL does not infer the surrounding column encoder automatically.
  return sql.param(value, encoder);
}
