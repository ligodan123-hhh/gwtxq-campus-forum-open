import { eq } from "drizzle-orm";

import {
  CAMPUS_PLACE_CATEGORY_LABELS,
  CAMPUS_PLACE_SCHOOL,
  CAMPUS_PLACE_SEED_ROWS,
  CAMPUS_PLACE_SOURCE_LABELS,
  campusPlaceAllows,
  filterCampusPlaces,
  normalizeCampusPlaceAliases,
  normalizeCampusPlaceTerm,
  type CampusPlaceCategory,
  type CampusPlaceSourceType,
  type CampusPlaceUsage,
  type CampusPlaceViewModel,
} from "@/lib/campus-places";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import { campusPlaces, platformAuditLogs } from "@/lib/server/db/schema";

type CampusPlaceRow = typeof campusPlaces.$inferSelect;

function toViewModel(
  row: CampusPlaceRow,
  nameById: Map<string, string>,
): CampusPlaceViewModel {
  const category = row.category as CampusPlaceCategory;
  const sourceType = row.sourceType as CampusPlaceSourceType;
  return {
    id: row.id,
    key: row.key,
    school: row.school,
    campus: row.campus,
    canonicalName: row.canonicalName,
    aliases: row.aliases,
    category,
    categoryLabel: CAMPUS_PLACE_CATEGORY_LABELS[category] ?? "其他地点",
    parentPlaceId: row.parentPlaceId,
    parentName: row.parentPlaceId ? nameById.get(row.parentPlaceId) ?? null : null,
    address: row.address,
    enabled: row.enabled,
    sortOrder: row.sortOrder,
    helpAllowed: row.helpAllowed,
    meetingAllowed: row.meetingAllowed,
    sourceType,
    sourceLabel: CAMPUS_PLACE_SOURCE_LABELS[sourceType],
    sourceNote: row.sourceNote,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
  };
}

export async function listCampusPlaces(input: {
  query?: string;
  usage?: CampusPlaceUsage;
  includeDisabled?: boolean;
} = {}) {
  const rows = await getDatabase().select().from(campusPlaces);
  const nameById = new Map(rows.map((row) => [row.id, row.canonicalName]));
  return filterCampusPlaces(
    rows.map((row) => toViewModel(row, nameById)),
    input,
  );
}

export async function findCampusPlace(placeId: string) {
  const rows = await getDatabase().select().from(campusPlaces);
  const row = rows.find((item) => item.id === placeId);
  if (!row) return null;
  return toViewModel(
    row,
    new Map(rows.map((item) => [item.id, item.canonicalName])),
  );
}

export async function requireCampusPlaceForUsage(
  placeId: string | null | undefined,
  usage: CampusPlaceUsage,
) {
  if (!placeId) return null;
  const place = await findCampusPlace(placeId);
  if (!place) throw new ApiError(400, "campus_place_not_found", "所选校园地点不存在。");
  if (!campusPlaceAllows(place, usage)) {
    throw new ApiError(409, "campus_place_unavailable", "所选地点当前不可用于这个场景。");
  }
  return place;
}

export async function seedCampusPlaceCatalog() {
  const db = getDatabase();
  const idByKey = new Map(CAMPUS_PLACE_SEED_ROWS.map((place) => [place.key, place.id]));
  await db.transaction(async (tx) => {
    for (const place of CAMPUS_PLACE_SEED_ROWS) {
      const values = {
        id: place.id,
        key: place.key,
        school: CAMPUS_PLACE_SCHOOL,
        campus: place.campus,
        canonicalName: place.canonicalName,
        aliases: normalizeCampusPlaceAliases(place.aliases, place.canonicalName),
        category: place.category,
        parentPlaceId: place.parentKey ? idByKey.get(place.parentKey) ?? null : null,
        address: place.address ?? "",
        enabled: place.enabled,
        sortOrder: place.sortOrder,
        helpAllowed: place.helpAllowed,
        meetingAllowed: place.meetingAllowed,
        sourceType: place.sourceType,
        sourceNote: place.sourceNote,
        verifiedAt: new Date("2026-08-16T00:00:00+08:00"),
        updatedAt: new Date(),
      };
      await tx
        .insert(campusPlaces)
        .values(values)
        .onConflictDoUpdate({
          target: campusPlaces.key,
          set: values,
        });
    }
  });
  return { version: 1, count: CAMPUS_PLACE_SEED_ROWS.length };
}

export type CampusPlaceAdminInput = {
  id?: string;
  campus: string;
  canonicalName: string;
  aliases: string[];
  category: CampusPlaceCategory;
  parentPlaceId: string | null;
  address: string;
  enabled: boolean;
  sortOrder: number;
  helpAllowed: boolean;
  meetingAllowed: boolean;
  sourceType: CampusPlaceSourceType;
  sourceNote: string;
  reason: string;
  idempotencyKey: string;
};

async function validateCampusPlaceInput(input: CampusPlaceAdminInput) {
  const places = await listCampusPlaces({ includeDisabled: true });
  const aliases = normalizeCampusPlaceAliases(input.aliases, input.canonicalName);
  const ownTerms = new Set(
    [input.canonicalName, ...aliases].map(normalizeCampusPlaceTerm),
  );
  const collision = places.find(
    (place) =>
      place.id !== input.id &&
      normalizeCampusPlaceTerm(place.campus) === normalizeCampusPlaceTerm(input.campus) &&
      [place.canonicalName, ...place.aliases]
        .map(normalizeCampusPlaceTerm)
        .some((term) => ownTerms.has(term)),
  );
  if (collision) {
    throw new ApiError(
      409,
      "campus_place_name_conflict",
      `名称或别名已由“${collision.canonicalName}”使用。`,
    );
  }
  if (input.parentPlaceId) {
    if (input.parentPlaceId === input.id) {
      throw new ApiError(400, "campus_place_parent_self", "地点不能把自己设为父地点。");
    }
    const parent = places.find((place) => place.id === input.parentPlaceId);
    if (!parent) throw new ApiError(400, "campus_place_parent_missing", "父地点不存在。");
    if (normalizeCampusPlaceTerm(parent.campus) !== normalizeCampusPlaceTerm(input.campus)) {
      throw new ApiError(400, "campus_place_parent_campus", "父地点必须属于同一校区。");
    }
  }
  return aliases;
}

export async function saveCampusPlace(
  input: CampusPlaceAdminInput & { actorStaffId: string },
) {
  const db = getDatabase();
  const [duplicateAudit] = await db
    .select({ targetId: platformAuditLogs.targetId })
    .from(platformAuditLogs)
    .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (duplicateAudit) return findCampusPlace(duplicateAudit.targetId);
  const aliases = await validateCampusPlaceInput(input);
  const before = input.id ? await findCampusPlace(input.id) : null;
  if (input.id && !before) {
    throw new ApiError(404, "campus_place_not_found", "要编辑的校园地点不存在。");
  }
  const values = {
    school: CAMPUS_PLACE_SCHOOL,
    campus: input.campus.trim(),
    canonicalName: input.canonicalName.trim(),
    aliases,
    category: input.category,
    parentPlaceId: input.parentPlaceId,
    address: input.address.trim(),
    enabled: input.enabled,
    sortOrder: input.sortOrder,
    helpAllowed: input.helpAllowed,
    meetingAllowed: input.meetingAllowed,
    sourceType: input.sourceType,
    sourceNote: input.sourceNote.trim(),
    verifiedAt: new Date(),
    updatedAt: new Date(),
  };
  const saved = await db.transaction(async (tx) => {
    const [row] = input.id
      ? await tx
          .update(campusPlaces)
          .set(values)
          .where(eq(campusPlaces.id, input.id))
          .returning()
      : await tx
          .insert(campusPlaces)
          .values({
            ...values,
            key: `operations-${crypto.randomUUID()}`,
          })
          .returning();
    if (!row) throw new ApiError(500, "campus_place_save_failed", "地点保存失败。");
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "feature.configure",
      action: before ? "campus_place.updated" : "campus_place.created",
      targetType: "campus_place",
      targetId: row.id,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        beforeName: before?.canonicalName ?? null,
        afterName: row.canonicalName,
        beforeEnabled: before?.enabled ?? null,
        afterEnabled: row.enabled,
      },
    });
    return row;
  });
  const all = await listCampusPlaces({ includeDisabled: true });
  return all.find((place) => place.id === saved.id) ?? null;
}
