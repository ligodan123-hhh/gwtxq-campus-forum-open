import { createHash } from "node:crypto";

export const CONTENT_RISK_ALGORITHM_VERSION = "content-risk-v2";

export type ContentRiskLevel = "LOW" | "MEDIUM" | "HIGH";
export type ContentModerationVisibility =
  | "public"
  | "limited"
  | "held"
  | "removed";
export type ContentSafetyRuleEffect = "SIGNAL" | "REVIEW" | "BLOCK";

/**
 * 风险评估适用范围：正文类（post/comment）与资料类（profile/circle/message）。
 * 规则未显式声明 scopes 时对所有范围生效。
 */
export const CONTENT_RISK_SCOPES = [
  "post",
  "comment",
  "profile",
  "circle",
  "message",
] as const;

export type ContentRiskScope = (typeof CONTENT_RISK_SCOPES)[number];

export type ContentSafetyRule = {
  key: string;
  literal: string;
  matchMode?: "literal" | "regex";
  severity?: "low" | "medium" | "high";
  allowlist?: string[];
  scopes?: ContentRiskScope[];
  category: string;
  effect: ContentSafetyRuleEffect;
  reasonCode: string;
  enabled: boolean;
  version: number;
};

export type ContentRiskInput = {
  scope?: ContentRiskScope;
  title?: string;
  summary?: string;
  body?: string;
  sourceNote?: string;
  locationLabel?: string;
  tags?: readonly string[];
  mediaAuditStatuses?: readonly string[];
  accountAgeDays?: number;
  recentPublishCount?: number;
  recentDuplicateCount?: number;
  recentNearDuplicateCount?: number;
  activeSanctionCount?: number;
  priorModerationCaseCount?: number;
};

export function validateContentSafetyPattern(
  pattern: string,
  matchMode: "literal" | "regex",
) {
  if (matchMode === "literal") return pattern.trim().length >= 2;
  if (!pattern.trim() || pattern.length > 160) return false;
  if (/\\[1-9]|\(\?<([=!])|\(\?<[a-z]/i.test(pattern)) return false;
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) return false;
  try {
    void new RegExp(pattern, "iu");
    return true;
  } catch {
    return false;
  }
}

function riskWeight(rule: ContentSafetyRule) {
  const severity = rule.severity === "high" ? 90 : rule.severity === "medium" ? 55 : 15;
  const effect = rule.effect === "BLOCK" ? 90 : rule.effect === "REVIEW" ? 55 : 15;
  return Math.max(severity, effect);
}

function ruleMatches(text: string, rule: ContentSafetyRule) {
  if (
    (rule.allowlist ?? []).some((item) => {
      const normalized = normalizeRiskText(item);
      return normalized && text.includes(normalized);
    })
  ) return false;
  if ((rule.matchMode ?? "literal") === "literal") {
    const literal = normalizeRiskText(rule.literal);
    return Boolean(literal && text.includes(literal));
  }
  if (!validateContentSafetyPattern(rule.literal, "regex")) return false;
  return new RegExp(rule.literal, "iu").test(text);
}

export function matchContentSafetyRules(
  input: ContentRiskInput,
  rules: readonly ContentSafetyRule[],
) {
  const text = normalizeRiskText(
    [
      input.title,
      input.summary,
      input.body,
      input.sourceNote,
      input.locationLabel,
      ...(input.tags ?? []),
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return rules
    .filter((rule) => rule.enabled)
    .filter((rule) => !rule.scopes?.length || rule.scopes.includes(input.scope ?? "post"))
    .filter((rule) => ruleMatches(text, rule));
}

export function contentRiskUserMessage(target: ContentRiskScope) {
  if (target === "post") {
    return "这段内容暂时无法发布。请检查是否包含高风险交易、违法服务或诱导性联系方式，调整后再试。";
  }
  if (target === "comment") {
    return "这条评论暂时无法发布。请删除高风险交易、违法服务或诱导性联系方式后再试。";
  }
  if (target === "profile") {
    return "昵称或简介暂时无法保存。请删除高风险交易、违法服务或诱导性联系方式后再试。";
  }
  if (target === "circle") {
    return "圈子名称或简介暂时无法提交。请删除高风险交易、违法服务或诱导性联系方式后再试。";
  }
  return "这条消息暂时无法发送。请删除高风险交易、违法服务或诱导性联系方式后再试。";
}

export type ContentRiskEvaluation = {
  algorithmVersion: typeof CONTENT_RISK_ALGORITHM_VERSION;
  contentRevision: string;
  riskLevel: ContentRiskLevel;
  riskScore: number;
  visibility: ContentModerationVisibility;
  reasonCodes: string[];
  ruleVersion: number;
  searchEligible: boolean;
  recommendationEligible: boolean;
};

export const DEFAULT_CONTENT_SAFETY_RULES: ContentSafetyRule[] = [
  {
    key: "illegal-fake-document",
    literal: "办假证",
    category: "illegal_service",
    effect: "BLOCK",
    reasonCode: "ILLEGAL_FAKE_DOCUMENT",
    enabled: true,
    version: 1,
  },
  {
    key: "illegal-exam-cheating",
    literal: "代考包过",
    category: "academic_integrity",
    effect: "BLOCK",
    reasonCode: "EXAM_CHEATING_SERVICE",
    enabled: true,
    version: 1,
  },
  {
    key: "illegal-identity-sale",
    literal: "出售身份证",
    category: "illegal_trade",
    effect: "BLOCK",
    reasonCode: "IDENTITY_DOCUMENT_TRADE",
    enabled: true,
    version: 1,
  },
  {
    key: "high-risk-loan",
    literal: "裸贷",
    category: "financial_harm",
    effect: "BLOCK",
    reasonCode: "HIGH_RISK_LENDING",
    enabled: true,
    version: 1,
  },
  {
    key: "off-platform-payment",
    literal: "加微信付款",
    category: "transaction_safety",
    effect: "REVIEW",
    reasonCode: "OFF_PLATFORM_PAYMENT",
    enabled: true,
    version: 1,
  },
  {
    key: "suspicious-link-prompt",
    literal: "点击陌生链接",
    category: "link_safety",
    effect: "REVIEW",
    reasonCode: "SUSPICIOUS_LINK_PROMPT",
    enabled: true,
    version: 1,
  },
  {
    key: "private-transfer-prompt",
    literal: "私下转账",
    category: "transaction_safety",
    effect: "SIGNAL",
    reasonCode: "PRIVATE_TRANSFER_PROMPT",
    enabled: true,
    version: 1,
  },
];

/**
 * Keep the code-owned safety baseline active while allowing a versioned
 * database row with the same key to replace (or explicitly disable) it.
 * Database-only keys are appended as custom rules.
 */
export function mergeContentSafetyRules<
  TBaseline extends ContentSafetyRule,
  TConfigured extends ContentSafetyRule,
>(
  baseline: readonly TBaseline[],
  configured: readonly TConfigured[],
): Array<TBaseline | TConfigured> {
  const configuredByKey = new Map(
    configured.map((rule) => [rule.key, rule] as const),
  );
  const baselineKeys = new Set(baseline.map((rule) => rule.key));
  return [
    ...baseline.map((rule) => configuredByKey.get(rule.key) ?? rule),
    ...configured.filter((rule) => !baselineKeys.has(rule.key)),
  ];
}

export function normalizeRiskText(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("zh-CN")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function contentRevision(input: ContentRiskInput) {
  const canonical = JSON.stringify({
    title: normalizeRiskText(input.title ?? ""),
    summary: normalizeRiskText(input.summary ?? ""),
    body: normalizeRiskText(input.body ?? ""),
    sourceNote: normalizeRiskText(input.sourceNote ?? ""),
    locationLabel: normalizeRiskText(input.locationLabel ?? ""),
    tags: [...(input.tags ?? [])].map(normalizeRiskText).sort(),
    mediaAuditStatuses: [...(input.mediaAuditStatuses ?? [])].sort(),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function evaluateContentRisk(
  input: ContentRiskInput,
  rules: readonly ContentSafetyRule[],
): ContentRiskEvaluation {
  const text = normalizeRiskText(
    [
      input.title,
      input.summary,
      input.body,
      input.sourceNote,
      input.locationLabel,
      ...(input.tags ?? []),
    ]
      .filter(Boolean)
      .join("\n"),
  );
  let riskScore = 0;
  const reasonCodes = new Set<string>();
  const activeRules = rules
    .filter((rule) => rule.enabled)
    .filter((rule) => !rule.scopes?.length || rule.scopes.includes(input.scope ?? "post"));

  for (const rule of matchContentSafetyRules(input, activeRules)) {
    reasonCodes.add(rule.reasonCode);
    riskScore = Math.max(riskScore, riskWeight(rule));
  }

  const urlCount = (text.match(/(?:https?:\/\/|www\.)[^\s]+/gi) ?? []).length;
  if (urlCount > 0) {
    reasonCodes.add("EXTERNAL_LINK");
    riskScore = Math.max(riskScore, 10);
  }
  if (urlCount >= 3) {
    reasonCodes.add("MASS_EXTERNAL_LINKS");
    riskScore = Math.max(riskScore, 55);
  }
  if ((input.mediaAuditStatuses ?? []).some((status) => status !== "approved")) {
    reasonCodes.add("MEDIA_REVIEW_REQUIRED");
    riskScore = Math.max(riskScore, 55);
  }

  const contactSignals = [
    /(?:微信|vx|v信)\s*[:：]?\s*[a-z0-9_-]{5,}/gi,
    /(?:qq)\s*[:：]?\s*\d{5,12}/gi,
    /(?<!\d)1[3-9]\d{9}(?!\d)/g,
  ].reduce((total, pattern) => total + (text.match(pattern) ?? []).length, 0);
  if (contactSignals >= 2) {
    reasonCodes.add("EXCESSIVE_CONTACT_INFO");
    riskScore = Math.max(riskScore, 48);
  }

  const promotionalSignals =
    (text.match(/(?:加微|私聊|代理|返利|兼职日结|扫码|付款|转账)/g) ?? [])
      .length + urlCount;
  if (promotionalSignals >= 3) {
    reasonCodes.add("SUSPICIOUS_PROMOTIONAL_BEHAVIOR");
    riskScore = Math.max(riskScore, 55);
  }

  if ((input.recentDuplicateCount ?? 0) >= 1) {
    reasonCodes.add("REPETITIVE_CONTENT");
    riskScore = Math.max(riskScore, 55);
  }
  if ((input.recentNearDuplicateCount ?? 0) >= 1) {
    reasonCodes.add("NEAR_DUPLICATE_CONTENT");
    riskScore = Math.max(riskScore, 55);
  }
  if (/(.)\1{7,}/u.test(text)) {
    reasonCodes.add("REPEATED_CHARACTER_SPAM");
    riskScore = Math.max(riskScore, 55);
  }
  if ((input.recentPublishCount ?? 0) >= 8) {
    reasonCodes.add("BURST_PUBLISHING");
    riskScore = Math.max(riskScore, 55);
  }
  if (
    (input.accountAgeDays ?? Number.POSITIVE_INFINITY) < 1 &&
    (contactSignals > 0 || promotionalSignals >= 2 || urlCount > 0)
  ) {
    reasonCodes.add("NEW_ACCOUNT_PROMOTIONAL_RISK");
    riskScore = Math.max(riskScore, 55);
  }
  if ((input.activeSanctionCount ?? 0) > 0) {
    reasonCodes.add("ACTIVE_ACCOUNT_SANCTION");
    riskScore = Math.max(riskScore, 55);
  }
  if ((input.priorModerationCaseCount ?? 0) >= 3) {
    reasonCodes.add("REPEAT_MODERATION_HISTORY");
    riskScore = Math.max(riskScore, 25);
  }

  const riskLevel: ContentRiskLevel =
    riskScore >= 80 ? "HIGH" : riskScore >= 45 ? "MEDIUM" : "LOW";
  const visibility: ContentModerationVisibility =
    riskLevel === "HIGH" ? "held" : riskLevel === "MEDIUM" ? "limited" : "public";
  const ruleVersion = Math.max(1, ...activeRules.map((rule) => rule.version));

  return {
    algorithmVersion: CONTENT_RISK_ALGORITHM_VERSION,
    contentRevision: contentRevision(input),
    riskLevel,
    riskScore,
    visibility,
    reasonCodes: [...reasonCodes].sort(),
    ruleVersion,
    searchEligible: riskLevel === "LOW",
    recommendationEligible: riskLevel === "LOW",
  };
}
