import {
  BUDDY_CATEGORIES,
  CAMPUS_HELP_CATEGORIES,
  CAMPUS_HELP_URGENCIES,
  helpDeadlineForUrgency,
  type BuddyCategory,
  type CampusHelpCategory,
  type CampusHelpUrgency,
} from "@/lib/campus-real-life";
import type { CampusPlaceViewModel } from "@/lib/campus-places";
import { ApiError } from "@/lib/server/api-response";

type FeatureData = Record<string, unknown>;

function textValue(data: FeatureData, ...keys: string[]) {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function boundedText(value: string, maximum: number, fieldLabel: string) {
  if (value.length > maximum) {
    throw new ApiError(400, "campus_real_life_field_too_long", `${fieldLabel}不能超过 ${maximum} 个字。`);
  }
  return value;
}

function requireEnum<T extends string>(input: {
  value: string;
  values: readonly T[];
  fieldLabel: string;
  code: string;
}) {
  if (!input.values.includes(input.value as T)) {
    throw new ApiError(400, input.code, `请选择有效的${input.fieldLabel}。`);
  }
  return input.value as T;
}

export function normalizeCampusRealLifePost(input: {
  type: string;
  featureData: FeatureData;
  campusPlace: CampusPlaceViewModel | null;
  scheduledAt: Date | null;
  now?: Date;
  allowPastBuddyStart?: boolean;
}) {
  if (input.type !== "errand" && input.type !== "buddy") {
    return {
      featureData: input.featureData,
      locationLabel: "",
    };
  }
  if (!input.campusPlace) {
    throw new ApiError(
      400,
      "campus_place_required",
      input.type === "errand" ? "请选择交接地点。" : "请选择集合地点。",
    );
  }

  const now = input.now ?? new Date();
  const locationNote = boundedText(
    textValue(input.featureData, "locationNote"),
    120,
    "地点补充说明",
  );
  const locationLabel = [input.campusPlace.canonicalName, locationNote]
    .filter(Boolean)
    .join(" · ");

  if (input.type === "errand") {
    const category = requireEnum<CampusHelpCategory>({
      value: textValue(input.featureData, "helpType", "category", "taskType"),
      values: CAMPUS_HELP_CATEGORIES,
      fieldLabel: "互助类别",
      code: "help_category_invalid",
    });
    const urgency = requireEnum<CampusHelpUrgency>({
      value: textValue(input.featureData, "urgency"),
      values: CAMPUS_HELP_URGENCIES,
      fieldLabel: "响应时间",
      code: "help_urgency_invalid",
    });
    const reward = boundedText(
      textValue(input.featureData, "reward", "rewardNote", "price"),
      80,
      "酬谢说明",
    );
    const deadline = helpDeadlineForUrgency(urgency, now).toISOString();
    return {
      locationLabel,
      featureData: {
        helpType: category,
        category,
        taskType: category,
        urgency,
        reward,
        rewardNote: reward,
        location: input.campusPlace.canonicalName,
        campusPlaceId: input.campusPlace.id,
        locationNote,
        deadline,
        expiresAt: deadline,
        status: "待接单",
      },
    };
  }

  const category = requireEnum<BuddyCategory>({
    value: textValue(input.featureData, "buddyType", "category"),
    values: BUDDY_CATEGORIES,
    fieldLabel: "搭子类别",
    code: "buddy_category_invalid",
  });
  const startsAtText = textValue(input.featureData, "startsAt");
  const startsAt = new Date(startsAtText);
  if (!startsAtText || Number.isNaN(startsAt.getTime())) {
    throw new ApiError(400, "buddy_start_invalid", "请选择有效的活动开始时间。");
  }
  const visibleAt = input.scheduledAt && input.scheduledAt > now ? input.scheduledAt : now;
  if (!input.allowPastBuddyStart && startsAt.getTime() <= visibleAt.getTime()) {
    throw new ApiError(400, "buddy_start_past", "活动开始时间必须晚于内容发布或排期时间。");
  }
  const endsAtText = textValue(input.featureData, "endsAt");
  const endsAt = endsAtText ? new Date(endsAtText) : null;
  if (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt)) {
    throw new ApiError(400, "buddy_end_invalid", "活动结束时间必须晚于开始时间。");
  }
  if (endsAt && endsAt.getTime() - startsAt.getTime() > 7 * 24 * 60 * 60_000) {
    throw new ApiError(400, "buddy_duration_too_long", "单次搭子活动最长可持续 7 天。");
  }
  const targetPeople = Number(input.featureData.targetPeople);
  if (!Number.isInteger(targetPeople) || targetPeople < 2 || targetPeople > 12) {
    throw new ApiError(400, "buddy_people_invalid", "搭子总人数需为 2–12 人。");
  }
  const budget = boundedText(
    textValue(input.featureData, "budget", "budgetNote", "price"),
    80,
    "预算说明",
  );
  const preference = boundedText(
    textValue(input.featureData, "preference"),
    120,
    "参与说明",
  );
  const expiresAt = (endsAt ?? new Date(startsAt.getTime() + 6 * 60 * 60_000)).toISOString();
  return {
    locationLabel,
    featureData: {
      buddyType: category,
      category,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt?.toISOString() ?? "",
      expiresAt,
      targetPeople,
      currentPeople: 1,
      budget,
      budgetNote: budget,
      preference,
      location: input.campusPlace.canonicalName,
      campusPlaceId: input.campusPlace.id,
      locationNote,
      status: "招募中",
    },
  };
}
