import catalog from "@/data/campus-places.v1.json";

export const CAMPUS_PLACE_CATEGORIES = [
  "campus",
  "teaching_building",
  "dining",
  "library",
  "sports",
  "dormitory_area",
  "entrance",
  "service",
  "meeting_point",
  "other",
] as const;

export type CampusPlaceCategory = (typeof CAMPUS_PLACE_CATEGORIES)[number];
export type CampusPlaceSourceType =
  | "official"
  | "owner_confirmed"
  | "community_operations";
export type CampusPlaceUsage = "help" | "meeting" | "any";

export type CampusPlaceViewModel = {
  id: string;
  key: string;
  school: string;
  campus: string;
  canonicalName: string;
  aliases: string[];
  category: CampusPlaceCategory;
  categoryLabel: string;
  parentPlaceId: string | null;
  parentName: string | null;
  address: string;
  enabled: boolean;
  sortOrder: number;
  helpAllowed: boolean;
  meetingAllowed: boolean;
  sourceType: CampusPlaceSourceType;
  sourceLabel: string;
  sourceNote: string;
  verifiedAt: string | null;
};

export type CampusPlaceSeedRow = Omit<
  CampusPlaceViewModel,
  | "school"
  | "categoryLabel"
  | "parentPlaceId"
  | "parentName"
  | "sourceLabel"
  | "verifiedAt"
> & {
  parentKey: string | null;
};

export const CAMPUS_PLACE_CATEGORY_LABELS: Record<CampusPlaceCategory, string> = {
  campus: "校区",
  teaching_building: "教学楼",
  dining: "用餐地点",
  library: "图书馆",
  sports: "体育设施",
  dormitory_area: "宿舍区",
  entrance: "校门",
  service: "校园服务",
  meeting_point: "集合点",
  other: "其他地点",
};

export const CAMPUS_PLACE_SOURCE_LABELS: Record<CampusPlaceSourceType, string> = {
  official: "学校官方资料",
  owner_confirmed: "项目所有者确认",
  community_operations: "社区运营补充",
};

export const CAMPUS_PLACE_SEED_VERSION = catalog.version;
export const CAMPUS_PLACE_SCHOOL = catalog.school;
export const CAMPUS_PLACE_SEED_ROWS = catalog.places as CampusPlaceSeedRow[];

export function normalizeCampusPlaceTerm(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, "")
    .toLocaleLowerCase("zh-CN");
}

export function normalizeCampusPlaceAliases(
  aliases: readonly string[],
  canonicalName = "",
) {
  const canonical = normalizeCampusPlaceTerm(canonicalName);
  const seen = new Set<string>();
  return aliases.flatMap((alias) => {
    const cleaned = alias.trim();
    const normalized = normalizeCampusPlaceTerm(cleaned);
    if (!cleaned || !normalized || normalized === canonical || seen.has(normalized)) {
      return [];
    }
    seen.add(normalized);
    return [cleaned];
  });
}

export function campusPlaceMatches(
  place: Pick<CampusPlaceViewModel, "canonicalName" | "campus" | "aliases"> & {
    parentName?: string | null;
  },
  query: string,
) {
  const keyword = normalizeCampusPlaceTerm(query);
  if (!keyword) return true;
  return [place.canonicalName, place.campus, place.parentName ?? "", ...place.aliases]
    .some((value) => normalizeCampusPlaceTerm(value).includes(keyword));
}

export function campusPlaceAllows(place: CampusPlaceViewModel, usage: CampusPlaceUsage) {
  if (!place.enabled) return false;
  if (usage === "help") return place.helpAllowed;
  if (usage === "meeting") return place.meetingAllowed;
  return true;
}

export function filterCampusPlaces(
  places: readonly CampusPlaceViewModel[],
  input: { query?: string; usage?: CampusPlaceUsage; includeDisabled?: boolean } = {},
) {
  const usage = input.usage ?? "any";
  return places
    .filter((place) => input.includeDisabled || campusPlaceAllows(place, usage))
    .filter((place) => campusPlaceMatches(place, input.query ?? ""))
    .sort(
      (left, right) =>
        left.campus.localeCompare(right.campus, "zh-CN") ||
        left.sortOrder - right.sortOrder ||
        left.canonicalName.localeCompare(right.canonicalName, "zh-CN"),
    );
}

export function campusPlaceSeedViewModels(): CampusPlaceViewModel[] {
  const idByKey = new Map(CAMPUS_PLACE_SEED_ROWS.map((place) => [place.key, place.id]));
  const nameByKey = new Map(
    CAMPUS_PLACE_SEED_ROWS.map((place) => [place.key, place.canonicalName]),
  );
  return CAMPUS_PLACE_SEED_ROWS.map((place) => ({
    id: place.id,
    key: place.key,
    school: CAMPUS_PLACE_SCHOOL,
    campus: place.campus,
    canonicalName: place.canonicalName,
    aliases: normalizeCampusPlaceAliases(place.aliases, place.canonicalName),
    category: place.category,
    categoryLabel: CAMPUS_PLACE_CATEGORY_LABELS[place.category],
    parentPlaceId: place.parentKey ? idByKey.get(place.parentKey) ?? null : null,
    parentName: place.parentKey ? nameByKey.get(place.parentKey) ?? null : null,
    address: place.address ?? "",
    enabled: place.enabled,
    sortOrder: place.sortOrder,
    helpAllowed: place.helpAllowed,
    meetingAllowed: place.meetingAllowed,
    sourceType: place.sourceType,
    sourceLabel: CAMPUS_PLACE_SOURCE_LABELS[place.sourceType],
    sourceNote: place.sourceNote,
    verifiedAt: null,
  }));
}

export function campusPlaceDisplayLabel(place: CampusPlaceViewModel) {
  return place.parentName && place.parentName !== place.canonicalName
    ? `${place.canonicalName} · ${place.campus}`
    : place.canonicalName;
}
