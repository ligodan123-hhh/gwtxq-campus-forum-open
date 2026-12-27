import { homeFeed } from "@/lib/mock-data";
import type { MockStoreState } from "@/lib/mock-store";
import { countQualifiedComments } from "@/lib/badge-rules";
import {
  getCircleContributionSummary,
  getCircleCreationEligibility,
  type CircleCreationEligibility,
} from "@/lib/circle-governance";

export type BadgeCategory = "identity" | "achievement" | "reputation" | "role" | "functional";
export type BadgeRarity = "common" | "uncommon" | "rare";
export type BadgeKind = "growth" | "certification" | "role" | "achievement" | "functional";
export type BadgeGroup =
  | "identity"
  | "community"
  | "mutual-aid"
  | "reputation"
  | "circle"
  | "functional";
export type BadgeShowcasePolicy = "public_optional" | "private_only" | "never";
export type BadgeActionKind =
  | "verification"
  | "publish"
  | "comment"
  | "activity"
  | "market"
  | "errand"
  | "skills"
  | "buddy"
  | "lost"
  | "treehole"
  | "circle"
  | "none";
export type BadgeProgressMode =
  | "IMMEDIATE"
  | "PENDING_CONFIRMATION"
  | "CONFIRMED_CONTRIBUTION";
export type BadgeTier = {
  level: 1 | 2 | 3 | 4 | 5;
  threshold: number;
  label: string;
  minRating?: number;
};

export type BadgeDefinition = {
  id: string;
  name: string;
  category: BadgeCategory;
  kind: BadgeKind;
  source?: string;
  description: string;
  criteriaText: string;
  unit: string;
  tiers: BadgeTier[];
  icon: string;
  rarity: BadgeRarity;
  group: BadgeGroup;
  showcasePolicy: BadgeShowcasePolicy;
  actionKind: BadgeActionKind;
  publicDescription: string;
  grantMode: "derived" | "manual" | "role" | "identity";
  defaultValidityDays: number | null;
  progressMode: BadgeProgressMode;
};

type BadgeDefinitionInput = Omit<
  BadgeDefinition,
  | "group"
  | "showcasePolicy"
  | "actionKind"
  | "publicDescription"
  | "grantMode"
  | "defaultValidityDays"
  | "progressMode"
> &
  Partial<
    Pick<
      BadgeDefinition,
      "group" | "showcasePolicy" | "actionKind" | "publicDescription"
      | "grantMode" | "defaultValidityDays" | "progressMode"
    >
  >;

export type UserBadge = {
  userId: string;
  badgeId: string;
  awardedAt: string;
  visible: boolean;
  isPrimary: boolean;
  showcaseSlot?: 1 | 2 | 3;
  status: "active" | "revoked";
};

export type UserActivitySummary = {
  activeSeconds: number;
  activeDays: string[];
  lastActiveAt?: string;
};

export type BadgeProgress = {
  definition: BadgeDefinition;
  current: number;
  target: number;
  percent: number;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  earned: boolean;
};

export type FunctionalBadgeViewModel = {
  id: "circle-create-access";
  kind: "functional";
  name: string;
  description: string;
  permissionKey: "circle.create";
  status: "active" | "locked";
  statusLabel: string;
  source: string;
  scope: string;
  progress: number;
  target: number;
  expiresAt: string | null;
  useHref: string;
  unlockCondition: string;
  showcasePolicy: BadgeShowcasePolicy;
  privateDetail?: string;
};

export function getFunctionalBadgeViewModels(
  eligibility?: CircleCreationEligibility,
): FunctionalBadgeViewModel[] {
  const qualified = Boolean(
    eligibility?.accountReady &&
    eligibility.studentIdentityVerified &&
    eligibility.contributorQualified,
  );
  const qualificationSource = qualified
    ? "学生认证与两枚成长徽章"
    : "同时完成在校生认证、初次发声和友善互动";

  return [
    {
      id: "circle-create-access",
      kind: "functional",
      name: "圈子发起资格",
      description: "完成学生认证并集齐初次发声、友善互动后可发起一个圈子；每位用户最多创建一个。",
      permissionKey: "circle.create",
      status: qualified ? "active" : "locked",
      statusLabel: qualified
        ? eligibility?.remainingSlots
          ? "可使用"
          : "资格有效，名额已用完"
        : "未解锁",
      source: qualificationSource,
      scope: "创建普通用户圈",
      progress: eligibility?.earnedRequiredBadgeCount ?? 0,
      target: eligibility?.requiredBadgeCount ?? 2,
      expiresAt: null,
      useHref: "/circles?tab=mine&create=1",
      unlockCondition: "邮箱已验证 + 有效在校生认证 + 初次发声、友善互动、校园常客各 Lv.1",
      showcasePolicy: "public_optional",
      privateDetail: eligibility
        ? `${eligibility.badgeRequirements.map((item) => `${item.earned ? "已获得" : `进度 ${item.current}/${item.threshold}${item.unit}`}「${item.name}」`).join("；")}；学生认证${eligibility.studentIdentityVerified ? "已完成" : "未完成"}；已创建 ${eligibility.activeOwnedCount}/1 个圈子。`
        : undefined,
    },
  ];
}

const five = (
  values: [number, number, number, number, number],
  labels: [string, string, string, string, string] = [
    "初识",
    "熟手",
    "进阶",
    "资深",
    "典范",
  ],
  ratingLevels?: Partial<Record<3 | 4 | 5, number>>,
): BadgeTier[] =>
  values.map((threshold, index) => ({
    level: (index + 1) as BadgeTier["level"],
    threshold,
    label: labels[index],
    ...(ratingLevels?.[(index + 1) as 3 | 4 | 5]
      ? { minRating: ratingLevels[(index + 1) as 3 | 4 | 5] }
      : {}),
  }));

const BADGE_DEFINITION_INPUTS: BadgeDefinitionInput[] = [
  {
    id: "campus-identity",
    name: "学生身份认证",
    category: "identity",
    kind: "certification",
    source: "verification",
    description: "已通过校园同学圈人工校园身份审核。",
    criteriaText: "提交脱敏材料并通过人工审核",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "校",
    rarity: "rare",
  },
  {
    id: "alumni-identity",
    name: "校友身份认证",
    category: "identity",
    kind: "certification",
    source: "verification",
    description: "已通过校园同学圈校友身份审核。",
    criteriaText: "提交脱敏校友证明并通过人工审核",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "友",
    rarity: "rare",
  },
  {
    id: "staff-identity",
    name: "教职工身份认证",
    category: "identity",
    kind: "certification",
    source: "verification",
    description: "已通过校园同学圈教职工身份审核。",
    criteriaText: "提交脱敏在职证明并通过严格人工审核",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "职",
    rarity: "rare",
  },
  {
    id: "organization-verified",
    name: "校园组织认证",
    category: "identity",
    kind: "certification",
    source: "verification",
    description: "该校园组织主体已通过校园同学圈审核。",
    criteriaText: "账号提交社团或机构授权材料并通过人工审核",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "组",
    rarity: "rare",
    showcasePolicy: "never",
  },
  {
    id: "first-post",
    name: "初次发声",
    category: "achievement",
    kind: "achievement",
    source: "community",
    description: "在同学圈留下第一条校园内容。",
    criteriaText: "成功发布 1 条内容",
    unit: "条",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "声",
    rarity: "common",
    progressMode: "IMMEDIATE",
  },
  {
    id: "first-reply",
    name: "初次回应",
    category: "achievement",
    kind: "achievement",
    source: "community",
    description: "第一次认真回应另一位同学。",
    criteriaText: "成功回应另一位同学 1 次",
    unit: "条",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "回",
    rarity: "common",
    progressMode: "IMMEDIATE",
  },
  {
    id: "first-help",
    name: "第一次帮忙",
    category: "achievement",
    kind: "achievement",
    source: "community",
    description: "第一次完成可被双方确认的校园互助。",
    criteriaText: "完成 1 次闲置、跑腿或失物互助",
    unit: "次",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "助",
    rarity: "uncommon",
    progressMode: "CONFIRMED_CONTRIBUTION",
  },
  {
    id: "campus-regular",
    name: "校园常客",
    category: "achievement",
    kind: "growth",
    source: "activity",
    description: "在不同日期持续留下有效的校园社区活动。",
    criteriaText: "累计有效活跃天数",
    unit: "天",
    tiers: five([3, 10, 30, 90, 180]),
    icon: "常",
    rarity: "common",
  },
  {
    id: "seven-days",
    name: "连续来访",
    category: "achievement",
    kind: "growth",
    source: "activity",
    description: "保持连续活跃，把同学圈变成校园日常。",
    criteriaText: "连续活跃天数",
    unit: "天",
    tiers: five([3, 7, 14, 30, 60]),
    icon: "续",
    rarity: "uncommon",
  },
  {
    id: "warm-commenter",
    name: "友善互动",
    category: "achievement",
    kind: "growth",
    source: "community",
    description: "认真回应其他同学，让校园交流更有来有往。",
    criteriaText: "对他人内容发布安全检查通过、未删除且非重复的有效回复",
    unit: "次",
    tiers: five([3, 15, 50, 150, 400]),
    icon: "暖",
    rarity: "uncommon",
    progressMode: "IMMEDIATE",
  },
  {
    id: "campus-recorder",
    name: "校园记录者",
    category: "achievement",
    kind: "growth",
    source: "community",
    description: "持续留下真实、清晰且通过审核的校园内容。",
    criteriaText: "累计发布审核通过的内容",
    unit: "条",
    tiers: five([1, 5, 20, 50, 120]),
    icon: "记",
    rarity: "uncommon",
  },
  {
    id: "quality-contributor",
    name: "优质贡献者",
    category: "achievement",
    kind: "achievement",
    source: "community",
    description: "持续提供清晰、有帮助并经平台确认的优质内容。",
    criteriaText: "由管理员基于明确内容记录人工授予",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "优",
    rarity: "rare",
    grantMode: "manual",
    actionKind: "publish",
    publicDescription: "曾为校园社区提供经平台确认的优质内容。",
    progressMode: "CONFIRMED_CONTRIBUTION",
  },
  {
    id: "founding-member",
    name: "创始成员",
    category: "achievement",
    kind: "achievement",
    source: "community",
    description: "记录校园同学圈早期共建成员的长期纪念荣誉。",
    criteriaText: "由平台按早期共建记录人工授予",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "始",
    rarity: "rare",
    grantMode: "manual",
    actionKind: "none",
    publicDescription: "校园同学圈早期共建纪念。",
    progressMode: "CONFIRMED_CONTRIBUTION",
  },
  {
    id: "trusted-seller",
    name: "可信交易者",
    category: "reputation",
    kind: "growth",
    source: "market",
    description: "以买方或卖方身份完成双方确认、无撤销的闲置流转，持续积累交易信誉。",
    criteriaText: "双方确认完成且未取消的闲置流转；买卖双方各计 1 次",
    unit: "次",
    tiers: five([1, 3, 10, 30, 80]),
    icon: "物",
    rarity: "rare",
  },
  {
    id: "errand-helper",
    name: "校园帮手",
    category: "reputation",
    kind: "growth",
    source: "errand",
    description: "可靠完成校园跑腿任务。",
    criteriaText: "双方确认的跑腿任务",
    unit: "单",
    tiers: five([1, 5, 15, 40, 100], undefined, { 3: 4.3, 4: 4.6, 5: 4.8 }),
    icon: "跑",
    rarity: "rare",
  },
  {
    id: "lost-guardian",
    name: "失物守护者",
    category: "reputation",
    kind: "growth",
    source: "lost",
    description: "帮助同学完成物品归还。",
    criteriaText: "双方确认的物品归还",
    unit: "次",
    tiers: five([1, 3, 10, 25, 60]),
    icon: "护",
    rarity: "rare",
  },
  {
    id: "skills-expert",
    name: "技能达人",
    category: "reputation",
    kind: "growth",
    source: "skills",
    description: "以可靠技能帮助校园里的同学。",
    criteriaText: "双方确认的技能服务",
    unit: "次",
    tiers: five([1, 5, 20, 50, 120], undefined, { 3: 4.3, 4: 4.6, 5: 4.8 }),
    icon: "技",
    rarity: "rare",
  },
  {
    id: "buddy-reliable",
    name: "靠谱搭子",
    category: "reputation",
    kind: "growth",
    source: "buddy",
    description: "认真参与约定，让每次搭子活动有始有终。",
    criteriaText: "双方确认的搭子活动",
    unit: "次",
    tiers: five([1, 5, 15, 40, 100]),
    icon: "搭",
    rarity: "rare",
  },
  {
    id: "treehole-echo",
    name: "温暖回声",
    category: "achievement",
    kind: "growth",
    source: "treehole",
    description: "在匿名空间留下被同学认可的善意回应。",
    criteriaText: "获得他人点赞的有效树洞回复",
    unit: "条",
    tiers: five([1, 5, 15, 40, 100]),
    icon: "回",
    rarity: "rare",
  },
  {
    id: "circle-builder",
    name: "圈子共建者",
    category: "achievement",
    kind: "growth",
    source: "circle",
    description: "通过签到、优质内容和有效回复参与圈子共建。",
    criteriaText: "完成有效圈子签到、审核通过的圈内内容或有效评论回复",
    unit: "次",
    tiers: five([3, 10, 30, 80, 200]),
    icon: "建",
    rarity: "rare",
  },
  {
    id: "circle-owner",
    name: "圈主",
    category: "role",
    kind: "role",
    source: "circle",
    description: "正在创建并管理一个同学圈。",
    criteriaText: "当前拥有至少一个圈子",
    unit: "个",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "圈",
    rarity: "uncommon",
  },
  {
    id: "circle-admin",
    name: "圈子管理员",
    category: "role",
    kind: "role",
    source: "circle",
    description: "正在协助维护一个同学圈。",
    criteriaText: "当前担任至少一个圈子管理员",
    unit: "个",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "管",
    rarity: "uncommon",
  },
  {
    id: "community-collaborator",
    name: "社区共创者",
    category: "role",
    kind: "role",
    source: "community",
    description: "受邀参与校园同学圈的社区共创与秩序维护。",
    criteriaText: "由平台授予并在任期内保持有效",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "创",
    rarity: "rare",
  },
  {
    id: "staff-admin",
    name: "社区管理员",
    category: "role",
    kind: "role",
    source: "community",
    description: "当前承担校园同学圈治理与高风险处置职责。",
    criteriaText: "当前拥有平台管理员角色",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "治",
    rarity: "rare",
    grantMode: "role",
    publicDescription: "当前承担校园同学圈社区治理职责。",
  },
  {
    id: "content-reviewer",
    name: "内容审核员",
    category: "role",
    kind: "role",
    source: "community",
    description: "当前承担内容审核、举报初审和秩序维护职责。",
    criteriaText: "当前拥有平台审核员角色",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "审",
    rarity: "rare",
    grantMode: "role",
    publicDescription: "当前承担校园同学圈内容审核职责。",
  },
  {
    id: "circle-create-access",
    name: "圈子发起资格",
    category: "functional",
    kind: "functional",
    source: "circle",
    description: "完成学生认证并集齐初次发声、友善互动后，可发起一个普通用户圈。",
    criteriaText: "邮箱已验证、在校生认证有效，并获得初次发声、友善互动、校园常客各 Lv.1",
    unit: "项",
    tiers: five([1, 1, 1, 1, 1]).slice(0, 1),
    icon: "启",
    rarity: "rare",
    group: "functional",
    showcasePolicy: "public_optional",
    actionKind: "circle",
    publicDescription: "已具备发起同学圈的资格。",
  },
];

function badgeMetadata(
  definition: BadgeDefinitionInput,
): Pick<
  BadgeDefinition,
  "group" | "showcasePolicy" | "actionKind" | "publicDescription"
  | "grantMode" | "defaultValidityDays" | "progressMode"
> {
  if (definition.kind === "certification")
    return {
      group: "identity",
      showcasePolicy: "never",
      actionKind: "verification",
      publicDescription: "校园身份已由校园同学圈核验。",
      grantMode: "identity",
      defaultValidityDays: null,
      progressMode: "CONFIRMED_CONTRIBUTION",
    };
  if (definition.kind === "role")
    return {
      group: "circle",
      showcasePolicy: "never",
      actionKind: "none",
      publicDescription: definition.description,
      grantMode: "role",
      defaultValidityDays: null,
      progressMode: "CONFIRMED_CONTRIBUTION",
    };

  const source = definition.source ?? "community";
  const actionKind: BadgeActionKind = [
    "market",
    "errand",
    "skills",
    "buddy",
    "lost",
    "treehole",
    "circle",
    "activity",
  ].includes(source)
    ? (source as BadgeActionKind)
    : definition.id === "first-post" || definition.id === "campus-recorder"
      ? "publish"
      : definition.id === "first-reply" || definition.id === "warm-commenter"
        ? "comment"
        : "activity";
  const group: BadgeGroup =
    definition.kind === "functional"
      ? "functional"
      : source === "circle"
        ? "circle"
        : ["market", "errand", "skills", "buddy", "lost"].includes(source)
          ? "mutual-aid"
          : definition.category === "reputation"
            ? "reputation"
            : "community";

  return {
    group,
    showcasePolicy:
      definition.kind === "functional" ? "public_optional" : "public_optional",
    actionKind,
    publicDescription: definition.description,
    grantMode: definition.kind === "functional" ? "derived" : "derived",
    defaultValidityDays: null,
    progressMode:
      actionKind === "publish" || actionKind === "comment" || actionKind === "activity"
        ? "PENDING_CONFIRMATION"
        : "CONFIRMED_CONTRIBUTION",
  };
}

export const BADGE_DEFINITIONS: BadgeDefinition[] = BADGE_DEFINITION_INPUTS.map(
  (definition) => ({ ...badgeMetadata(definition), ...definition }),
);

export const BADGE_DEFINITION_MAP = new Map(
  BADGE_DEFINITIONS.map((definition) => [definition.id, definition]),
);

export function badgeLevelFor(
  definition: BadgeDefinition,
  current: number,
  averageRating = 5,
): 0 | 1 | 2 | 3 | 4 | 5 {
  let level: 0 | 1 | 2 | 3 | 4 | 5 = 0;
  for (const tier of definition.tiers) {
    if (current >= tier.threshold && averageRating >= (tier.minRating ?? 0))
      level = tier.level;
  }
  return level;
}

export function nextBadgeTier(definition: BadgeDefinition, level: number) {
  return definition.tiers.find((tier) => tier.level > level) ?? null;
}

function average(values: number[]) {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
}

function qualifiedMockCommentCount(state: MockStoreState, userId: string) {
  const authorByPost = new Map<string, string>([
    ...homeFeed.map((item) => [item.detailId, item.authorId] as const),
    ...state.myPosts.map((item) => [item.detailId, item.authorId] as const),
    ...state.functionPosts.map((item) => [item.detailId, item.authorId] as const),
  ]);
  return countQualifiedComments(
    state.myComments
      .filter(
        (comment) =>
          comment.authorId === userId &&
          !state.deletedCommentIds.includes(comment.id) &&
          authorByPost.get(comment.postId) !== userId,
      )
      .map((comment) => ({
        body: comment.text,
        createdAt: comment.createdAtIso,
      })),
  );
}

function meaningfulMockActivityDays(state: MockStoreState, userId: string) {
  const days = new Set<string>();
  const allPosts = [...homeFeed, ...state.myPosts, ...state.functionPosts];
  const authorByPost = new Map(
    allPosts.map((post) => [post.detailId, post.authorId] as const),
  );
  for (const post of allPosts) {
    if (
      post.authorId === userId &&
      post.auditStatus !== "rejected" &&
      post.auditStatus !== "hidden" &&
      post.createdAtIso
    )
      days.add(post.createdAtIso.slice(0, 10));
  }
  for (const comment of state.myComments) {
    if (
      comment.authorId === userId &&
      !state.deletedCommentIds.includes(comment.id) &&
      authorByPost.get(comment.postId) !== userId &&
      comment.text.trim().length >= 6 &&
      comment.createdAtIso
    )
      days.add(comment.createdAtIso.slice(0, 10));
  }
  return [...days].sort();
}

function longestDayStreak(days: string[]) {
  let longest = 0;
  let current = 0;
  let previous = Number.NaN;
  for (const day of days) {
    const value = Date.parse(`${day}T00:00:00.000Z`) / 86_400_000;
    current = value === previous + 1 ? current + 1 : 1;
    longest = Math.max(longest, current);
    previous = value;
  }
  return longest;
}

function metric(
  state: MockStoreState,
  userId: string,
  badgeId: string,
): { current: number; target: number; qualifies: boolean } {
  const definition = BADGE_DEFINITION_MAP.get(badgeId);
  const target = definition?.tiers[0]?.threshold ?? 1;
  if (definition?.kind === "certification" || definition?.grantMode === "manual") {
    return { current: 0, target, qualifies: false };
  }
  if (badgeId === "first-post" || badgeId === "campus-recorder") {
    const count =
      homeFeed.filter((item) => item.authorId === userId).length +
      state.myPosts.filter(
        (item) =>
          item.authorId === userId &&
          item.auditStatus !== "rejected" &&
          item.auditStatus !== "hidden",
      ).length +
      state.functionPosts.filter(
        (item) =>
          item.authorId === userId &&
          item.auditStatus !== "rejected" &&
          item.auditStatus !== "hidden",
      ).length;
    return { current: count, target, qualifies: count >= target };
  }
  if (badgeId === "first-reply") {
    const count = qualifiedMockCommentCount(state, userId);
    return { current: count, target, qualifies: count >= target };
  }
  if (badgeId === "first-help") {
    const errands = state.errandAssignments.filter(
      (record) => record.runnerId === userId && record.status === "completed",
    ).length;
    const lost = state.lostFoundCases.filter(
      (record) =>
        record.participantId === userId && record.status === "completed",
    ).length;
    const market = new Set(
      state.pendingTransactions
        .filter(
          (transaction) =>
            transaction.status === "completed" &&
            (transaction.sellerId === userId || transaction.buyerId === userId),
        )
        .map((transaction) => transaction.productId),
    ).size;
    const count = errands + lost + market;
    return { current: count, target, qualifies: count >= target };
  }
  if (badgeId === "campus-regular") {
    const days = meaningfulMockActivityDays(state, userId).length;
    return { current: days, target, qualifies: days >= target };
  }
  if (badgeId === "seven-days") {
    const days = longestDayStreak(meaningfulMockActivityDays(state, userId));
    return { current: days, target, qualifies: days >= target };
  }
  if (badgeId === "warm-commenter") {
    const count = qualifiedMockCommentCount(state, userId);
    return { current: count, target, qualifies: count >= target };
  }
  if (badgeId === "trusted-seller") {
    const completed = new Set(
      state.pendingTransactions
        .filter(
          (transaction) =>
            transaction.status === "completed" &&
            (transaction.sellerId === userId || transaction.buyerId === userId),
        )
        .map((transaction) => transaction.productId),
    ).size;
    return { current: completed, target, qualifies: completed >= target };
  }
  if (badgeId === "errand-helper") {
    const completed = state.errandAssignments.filter(
      (record) => record.runnerId === userId && record.status === "completed",
    ).length;
    const rating = average(
      state.workflowReviews
        .filter(
          (review) =>
            review.featureType === "errand" &&
            review.revieweeId === userId &&
            review.auditStatus !== "rejected",
        )
        .map((review) => review.rating),
    );
    return {
      current: completed,
      target,
      qualifies:
        completed >= target && rating >= (definition?.tiers[0]?.minRating ?? 0),
    };
  }
  if (badgeId === "lost-guardian") {
    const completed = state.lostFoundCases.filter(
      (record) =>
        record.participantId === userId && record.status === "completed",
    ).length;
    return { current: completed, target, qualifies: completed >= target };
  }
  if (badgeId === "treehole-echo") {
    const replies = state.myComments.filter(
      (comment) =>
        comment.authorId === userId &&
        !state.deletedCommentIds.includes(comment.id),
    ).length;
    return { current: replies, target, qualifies: replies >= target };
  }
  if (badgeId === "circle-builder") {
    const contributions = getCircleContributionSummary(state, userId).count;
    return {
      current: contributions,
      target,
      qualifies: contributions >= target,
    };
  }
  if (badgeId === "skills-expert" || badgeId === "buddy-reliable")
    return { current: 0, target, qualifies: false };
  if (badgeId === "circle-admin") {
    const administered = state.createdCircles.filter(
      (circle) =>
        circle.adminIds?.includes(userId) && circle.auditStatus !== "rejected",
    ).length;
    return { current: administered, target, qualifies: administered >= target };
  }
  if (badgeId === "community-collaborator")
    return { current: 0, target, qualifies: false };
  if (badgeId === "circle-create-access") {
    const eligibility = getCircleCreationEligibility(state, userId);
    const qualifies = Boolean(
      eligibility.accountReady &&
        eligibility.studentIdentityVerified &&
        eligibility.contributorQualified,
    );
    return { current: qualifies ? 1 : 0, target, qualifies };
  }
  const owned = state.createdCircles.filter(
    (circle) => circle.ownerId === userId && circle.auditStatus !== "rejected",
  ).length;
  return { current: owned, target, qualifies: owned >= target };
}

export function getBadgeProgress(
  state: MockStoreState,
  userId: string,
): BadgeProgress[] {
  const earned = new Set(
    state.userBadges
      .filter((badge) => badge.userId === userId && badge.status === "active")
      .map((badge) => badge.badgeId),
  );
  return BADGE_DEFINITIONS.map((definition) => {
    const result = metric(state, userId, definition.id);
    const level = badgeLevelFor(definition, result.current);
    const next = nextBadgeTier(definition, level);
    const previousThreshold =
      definition.tiers.find((tier) => tier.level === level)?.threshold ?? 0;
    const nextThreshold =
      next?.threshold ?? Math.max(previousThreshold, result.current, 1);
    return {
      definition,
      current: result.current,
      target: nextThreshold,
      percent: next
        ? Math.min(
            100,
            Math.round(
              ((result.current - previousThreshold) /
                Math.max(1, nextThreshold - previousThreshold)) *
                100,
            ),
          )
        : 100,
      level,
      earned: earned.has(definition.id) || level > 0,
    };
  });
}

export function evaluateUserBadges(state: MockStoreState, userId: string) {
  const reconciledBadges = state.userBadges.map((badge) => {
    const definition = BADGE_DEFINITION_MAP.get(badge.badgeId);
    if (badge.userId !== userId || definition?.kind !== "functional") return badge;
    const active = metric(state, userId, badge.badgeId).qualifies;
    return {
      ...badge,
      status: active ? ("active" as const) : ("revoked" as const),
      visible: active ? badge.visible : false,
      isPrimary: active ? badge.isPrimary : false,
      showcaseSlot: active ? badge.showcaseSlot : undefined,
    };
  });
  const existing = new Set(
    reconciledBadges
      .filter((badge) => badge.userId === userId && badge.status === "active")
      .map((badge) => badge.badgeId),
  );
  const newlyAwarded = BADGE_DEFINITIONS.filter(
    (definition) =>
      !existing.has(definition.id) &&
      metric(state, userId, definition.id).qualifies,
  );
  if (!newlyAwarded.length) return { badges: reconciledBadges, newlyAwarded };
  const now = new Date().toISOString();
  return {
    newlyAwarded,
    badges: [
      ...reconciledBadges,
      ...newlyAwarded.map(
        (definition): UserBadge => ({
          userId,
          badgeId: definition.id,
          awardedAt: now,
          visible: true,
          isPrimary: false,
          status: "active",
        }),
      ),
    ],
  };
}

export function getPrimaryBadge(state: MockStoreState, userId: string) {
  const record = state.userBadges.find(
    (badge) =>
      badge.userId === userId &&
      badge.status === "active" &&
      badge.visible &&
      badge.isPrimary,
  );
  const definition = record
    ? BADGE_DEFINITIONS.find((item) => item.id === record.badgeId)
    : undefined;
  return definition && definition.showcasePolicy === "public_optional"
    ? definition
    : undefined;
}

export function getPrimaryBadgeView(state: MockStoreState, userId: string) {
  const definition = getPrimaryBadge(state, userId);
  if (!definition) return undefined;
  const level = getBadgeProgress(state, userId).find(
    (item) => item.definition.id === definition.id,
  )?.level;
  return {
    id: definition.id,
    name: definition.name,
    kind: definition.kind,
    level: level && level > 0 ? level : undefined,
  };
}
