import type {
  BuddyMatch,
  ErrandTask,
  LostFoundEntry,
  MarketGood,
  SkillService,
} from "@/lib/mock-function-circles";
import {
  getCatalogFunctionPosts,
  getFunctionPostStatus,
  getProfileById,
  type MockStoreState,
} from "@/lib/mock-store";
import {
  normalizeBuddyCategory,
  normalizeHelpCategory,
  normalizeHelpUrgency,
} from "@/lib/campus-real-life";
import { formatCampusDateTime } from "@/lib/campus-time";

function text(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function number(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function marketCategory(raw: string) {
  const mapping: Record<string, string> = {
    数码: "数码产品",
    教材: "教材资料",
    教材资料: "教材资料",
    数码产品: "数码产品",
    生活: "宿舍好物",
    宿舍好物: "宿舍好物",
    美妆: "服饰鞋包",
    服饰: "服饰鞋包",
    服饰鞋包: "服饰鞋包",
    运动: "其他",
    其他: "其他",
  };
  return mapping[raw] ?? "其他";
}

export function localMarketGoods(state: MockStoreState): MarketGood[] {
  return getCatalogFunctionPosts(state, { viewerId: state.profile.id, mode: "feature", type: "market" }).map((item) => ({
    id: item.detailId,
    title: item.title,
    price: text(item.functionData.price, "价格面议"),
    originalPrice: text(item.functionData.originalPrice),
    condition: text(item.functionData.condition, "成色待补充"),
    category: marketCategory(text(item.functionData.category, "其他")),
    location: text(item.functionData.location, "校内自提"),
    sellerId: item.authorId,
    sellerName: item.authorName,
    sellerInitials: item.authorInitials,
    listedAt: item.createdAt,
    createdAt: text(item.functionData.createdAtIso, item.createdAt),
    expiresAt: text(item.functionData.expiresAt),
    status: text(item.functionData.status, "active") as MarketGood["status"],
    tags: item.tags,
    coverTone: item.visualTone === "gold" ? "gold" : "blue",
    description: item.excerpt,
    safetyTip: "平台仅展示信息，不提供支付担保；建议校内公共区域面交。",
  }));
}

export function localErrandTasks(state: MockStoreState): ErrandTask[] {
  return getCatalogFunctionPosts(state, { viewerId: state.profile.id, mode: "feature", type: "errand" }).map((item) => ({
    id: item.detailId,
    title: item.title,
    type: normalizeHelpCategory(item.functionData.helpType ?? item.functionData.category ?? item.functionData.taskType),
    reward: text(item.functionData.reward, "无偿互助"),
    deadline: text(item.functionData.deadline, "时间待定"),
    from: text(item.functionData.location, "地点待定"),
    to: text(item.functionData.locationNote, "公共区域交接"),
    urgency: normalizeHelpUrgency(item.functionData.urgency) as ErrandTask["urgency"],
    status: getFunctionPostStatus(state, item) as ErrandTask["status"],
    publisherId: item.authorId,
    createdAt: text(item.functionData.createdAtIso, item.createdAt),
    expiresAt: text(item.functionData.expiresAt),
    publisher: item.authorName,
    description: item.excerpt,
    safetyTip: "赏金只是文本意向，不做真实支付或担保。",
  }));
}

export function localSkillServices(state: MockStoreState): SkillService[] {
  return getCatalogFunctionPosts(state, {
    viewerId: state.profile.id,
    mode: "feature",
    type: "skills",
  }).map((item) => {
    const profile = getProfileById(state, item.authorId);
    return {
      id: item.detailId,
      title: item.title,
      type: text(item.functionData.serviceType, "其他"),
      price: text(item.functionData.price, "方式可聊"),
      providerId: item.authorId,
      providerName: item.authorName,
      providerInitials: item.authorInitials,
      providerAvatarMediaId: profile?.avatarMediaId ?? null,
      profileHref:
        item.authorId === state.profile.id
          ? "/me"
          : `/profile/local?userId=${encodeURIComponent(item.authorId)}`,
      rating: "新服务",
      praiseCount: 0,
      availableTime: text(item.functionData.availableTime, "时间可约"),
      tags: item.tags,
      intro: item.excerpt,
      note: "不提供代写、代考、诈骗引流等违规服务。",
    };
  });
}

export function localBuddyMatches(state: MockStoreState): BuddyMatch[] {
  return getCatalogFunctionPosts(state, { viewerId: state.profile.id, mode: "feature", type: "buddy" }).map((item) => ({
    id: item.detailId,
    title: item.title,
    type: normalizeBuddyCategory(item.functionData.buddyType ?? item.functionData.category),
    time: formatCampusDateTime(text(item.functionData.startsAt, text(item.functionData.time))),
    location: text(item.functionData.location, "地点待定"),
    currentPeople: number(item.functionData.currentPeople, 1),
    targetPeople: number(item.functionData.targetPeople, 2),
    createdAt: text(item.functionData.createdAtIso, item.createdAt),
    expiresAt: text(item.functionData.expiresAt),
    status: text(item.functionData.status, "active") as BuddyMatch["status"],
    initiatorId: item.authorId,
    initiator: item.authorName,
    preference: text(item.functionData.preference, "不限"),
    tags: item.tags,
    description: item.excerpt,
  }));
}

export function localLostFoundEntries(state: MockStoreState): LostFoundEntry[] {
  return getCatalogFunctionPosts(state, { viewerId: state.profile.id, mode: "feature", type: "lost" }).map((item) => ({
    id: item.detailId,
    kind: text(item.functionData.kind, "lost") === "found" ? "捡到" : "丢失",
    itemName: item.title,
    location: text(item.functionData.location, "地点待补充"),
    time: text(item.functionData.happenedAt, item.createdAt),
    feature: item.excerpt,
    status: getFunctionPostStatus(state, item) as LostFoundEntry["status"],
    publisher: item.authorName,
    publisherId: item.authorId,
    imageTone: item.visualTone === "coral" ? "coral" : "mint",
    description: item.excerpt,
    claimTip: "不要公开手机号、宿舍号或证件号，建议先通过站内私信沟通。",
  }));
}
