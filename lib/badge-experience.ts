import type { BadgeDefinition, BadgeShowcasePolicy } from "@/lib/badges";
import type { BadgeLifecycleState } from "@/lib/identity-recognition";

export type BadgeDashboardItemView = {
  definition: BadgeDefinition;
  progress: number;
  pendingProgress?: number;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  earned: boolean;
  visible: boolean;
  nextTier: BadgeDefinition["tiers"][number] | null;
  percent: number;
  slot: 1 | 2 | 3 | null;
  unlockedAt: Array<{ level: number; at: string }>;
  lifecycle?: BadgeLifecycleState;
  expiresAt?: string | null;
  revokedReason?: string;
};

export type BadgeShowcaseItem = {
  slot: 1 | 2 | 3;
  primary: boolean;
  item: BadgeDashboardItemView | null;
};

export type BadgeCenterTab = "overview" | "badges" | "permissions";

export type BadgeActionTarget = {
  kind: BadgeDefinition["actionKind"];
  href: string;
  label: string;
  title: string;
  reason: string;
  contentId?: string;
};

export type BadgeActionCandidate = {
  id: string;
  authorId: string;
  title: string;
  href?: string;
  badgeActionKey?: string;
  approved?: boolean;
  deleted?: boolean;
  anonymous?: boolean;
  commentCount?: number;
};

export type BadgeHubViewModel = {
  showcase: BadgeShowcaseItem[];
  primaryGoal: BadgeDashboardItemView | null;
  secondaryGoals: BadgeDashboardItemView[];
  recent: Array<{
    item: BadgeDashboardItemView;
    level: number;
    at: string;
  }>;
  growth: BadgeDashboardItemView[];
  functional: BadgeDashboardItemView[];
  earnedCount: number;
  ongoingCount: number;
};

export type BadgeDetailViewModel = {
  item: BadgeDashboardItemView;
  action: BadgeActionTarget;
  showcasePolicy: BadgeShowcasePolicy;
  remaining: number;
  rule: string;
  excluded: string[];
};

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function stableDay(now: Date) {
  return now.toISOString().slice(0, 10);
}

function genericAction(definition: BadgeDefinition): BadgeActionTarget {
  const actions: Record<
    Exclude<BadgeDefinition["actionKind"], "comment">,
    Omit<BadgeActionTarget, "kind">
  > = {
    verification: {
      href: "/settings/verification",
      label: "查看身份认证",
      title: "完成校园身份核验",
      reason: "认证只增加可信标识，不影响基础社区功能。",
    },
    publish: {
      href: "/post/new?type=daily&from=/me/badges",
      label: "发布一条动态",
      title: "记录一次校园日常",
      reason: "发布审核通过且未删除的内容后才会计入。",
    },
    activity: {
      href: "/?channel=latest",
      label: "看看最新动态",
      title: "参与一次有意义的互动",
      reason: "有效发布、评论或校园互助会记录为活跃日。",
    },
    market: {
      href: "/circles/market",
      label: "去二手市场",
      title: "完成一次可靠的闲置流转",
      reason: "只有双方确认完成的记录才会计入。",
    },
    errand: {
      href: "/circles/errand",
      label: "去校园跑腿",
      title: "帮助同学完成一件校园小事",
      reason: "接单者提交完成、发布者确认后才会计入。",
    },
    skills: {
      href: "/circles/skills",
      label: "去技能服务",
      title: "用擅长的事帮助同学",
      reason: "只统计双方确认完成的技能服务。",
    },
    buddy: {
      href: "/circles/buddy",
      label: "去寻找搭子",
      title: "认真完成一次搭子约定",
      reason: "加入并完成活动后，由参与双方确认。",
    },
    lost: {
      href: "/circles/lost-found",
      label: "去失物招领",
      title: "帮助一件物品回到主人身边",
      reason: "提交线索不直接计入，完成交接并确认后才计入。",
    },
    treehole: {
      href: "/circles/treehole",
      label: "去树洞看看",
      title: "留下一次善意回应",
      reason: "匿名身份不会公开，自己的互动也不会计入。",
    },
    circle: {
      href: "/circles?tab=mine",
      label: "参与圈子共建",
      title: "为一个同学圈认真贡献",
      reason: "优先进入已加入圈子；没有圈子时可去发现页看看。",
    },
    none: {
      href: "/me/badges",
      label: "返回徽章中心",
      title: "这是一项身份或角色记录",
      reason: "无需通过额外行动解锁。",
    },
  };
  return { kind: definition.actionKind, ...actions[definition.actionKind as Exclude<BadgeDefinition["actionKind"], "comment">] };
}

export function resolveBadgeActionTarget(
  definition: BadgeDefinition,
  options: {
    viewerId: string;
    candidates?: BadgeActionCandidate[];
    now?: Date;
    from?: string;
  },
): BadgeActionTarget {
  if (definition.actionKind !== "comment") return genericAction(definition);

  const candidates = (options.candidates ?? []).filter(
    (candidate) =>
      candidate.authorId !== options.viewerId &&
      candidate.approved !== false &&
      !candidate.deleted,
  );
  const official = candidates.find(
    (candidate) =>
      candidate.badgeActionKey === definition.id ||
      candidate.badgeActionKey === "thoughtful-reply",
  );
  const fallbackPool = candidates
    .slice()
    .sort(
      (left, right) =>
        (left.commentCount ?? 0) - (right.commentCount ?? 0) ||
        left.id.localeCompare(right.id),
    );
  const now = options.now ?? new Date();
  const fallback = fallbackPool.length
    ? fallbackPool[
        stableHash(`${options.viewerId}:${definition.id}:${stableDay(now)}`) %
          fallbackPool.length
      ]
    : undefined;
  const target = official ?? fallback;
  if (!target)
    return {
      kind: "comment",
      href: "/?channel=latest",
      label: "寻找一条动态",
      title: "认真回应一位同学",
      reason: "暂时没有合适的精选内容，先去最新动态看看。",
    };

  const from = encodeURIComponent(options.from ?? `/me/badges/${definition.id}`);
  return {
    kind: "comment",
    contentId: target.id,
    href:
      target.href ??
      `/posts/${target.id}?focus=comments&from=${from}#comments`,
    label: "去认真回应",
    title: target.title,
    reason: official
      ? "这是为成长行动准备的校园精选内容。"
      : (target.commentCount ?? 0) === 0
        ? "这条内容还没有收到回应。"
        : "这条内容正在等待更多真实交流。",
  };
}

export function buildBadgeHubViewModel(
  items: BadgeDashboardItemView[],
): BadgeHubViewModel {
  const displayable = items.filter(
    (item) =>
      item.definition.kind !== "certification" &&
      item.definition.kind !== "role",
  );
  const growth = displayable.filter((item) => item.definition.kind !== "functional");
  const functional = displayable.filter((item) => item.definition.kind === "functional");
  const goals = growth
    .filter((item) => item.nextTier)
    .sort((left, right) => {
      const started = Number(right.progress > 0) - Number(left.progress > 0);
      return started || right.percent - left.percent || left.definition.name.localeCompare(right.definition.name);
    });
  const recent = displayable
    .flatMap((item) => item.unlockedAt.map((unlock) => ({ item, ...unlock })))
    .sort((left, right) => Date.parse(right.at) - Date.parse(left.at))
    .slice(0, 3);

  return {
    showcase: ([1, 2, 3] as const).map((slot) => ({
      slot,
      primary: slot === 1,
      item: displayable.find((item) => item.slot === slot) ?? null,
    })),
    primaryGoal: goals[0] ?? null,
    secondaryGoals: goals.slice(1, 3),
    recent,
    growth,
    functional,
    earnedCount: growth.filter(
      (item) =>
        item.earned &&
        item.lifecycle !== "expired" &&
        item.lifecycle !== "revoked",
    ).length,
    ongoingCount: goals.length,
  };
}

export function badgeProgressRule(definition: BadgeDefinition) {
  if (["market", "errand", "skills", "buddy", "lost"].includes(definition.source ?? ""))
    return "只统计双方确认完成的有效记录；取消、撤销和重复事件不会计入。";
  if (definition.actionKind === "comment")
    return "只统计写在他人有效内容下的认真回复；重复文本、自我互动和已删除内容不计入。";
  if (definition.source === "activity")
    return "按有意义的互动日记录，停留页面或反复刷新不会增加进度。";
  if (definition.source === "treehole")
    return "只统计获得其他账号认可的有效回复，匿名身份不会被公开。";
  if (definition.source === "circle")
    return "只统计审核通过、未删除且符合每日上限的圈子贡献。";
  return "只统计审核通过且未删除的有效内容；重复或无效记录不会计入。";
}

export function buildBadgeDetailViewModel(
  item: BadgeDashboardItemView,
  action: BadgeActionTarget,
): BadgeDetailViewModel {
  return {
    item,
    action,
    showcasePolicy: item.definition.showcasePolicy,
    remaining: Math.max(0, (item.nextTier?.threshold ?? item.progress) - item.progress),
    rule: badgeProgressRule(item.definition),
    excluded: ["自己的点赞或回复", "重复文本与重复事件", "已删除、驳回或撤销的记录"],
  };
}
