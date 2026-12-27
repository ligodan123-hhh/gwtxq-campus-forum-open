import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * The single structured directory for campus locations. Business records keep
 * their legacy text labels, while campusPlaceId points at this canonical row.
 */
export const campusPlaces = pgTable(
  "campus_places",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    key: text("key").notNull().unique(),
    school: text("school").notNull(),
    campus: text("campus").notNull(),
    canonicalName: text("canonical_name").notNull(),
    aliases: jsonb("aliases").$type<string[]>().default([]).notNull(),
    category: text("category").notNull(),
    parentPlaceId: uuid("parent_place_id"),
    address: text("address").default("").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    helpAllowed: boolean("help_allowed").default(true).notNull(),
    meetingAllowed: boolean("meeting_allowed").default(true).notNull(),
    sourceType: text("source_type")
      .$type<"official" | "owner_confirmed" | "community_operations">()
      .notNull(),
    sourceNote: text("source_note").default("").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("campus_places_campus_name_idx").on(
      table.campus,
      sql`lower(${table.canonicalName})`,
    ),
    index("campus_places_enabled_sort_idx").on(
      table.enabled,
      table.campus,
      table.sortOrder,
    ),
    index("campus_places_parent_sort_idx").on(
      table.parentPlaceId,
      table.sortOrder,
    ),
    foreignKey({
      columns: [table.parentPlaceId],
      foreignColumns: [table.id],
      name: "campus_places_parent_fk",
    }).onDelete("set null"),
    check("campus_places_sort_order_check", sql`${table.sortOrder} >= 0`),
    check(
      "campus_places_parent_not_self_check",
      sql`${table.parentPlaceId} is null or ${table.parentPlaceId} <> ${table.id}`,
    ),
  ],
);
