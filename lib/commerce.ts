export const ACTIVE_COMMERCE_PRODUCT_CODES = [
  "PERSONAL_PLUS_MONTHLY",
  "PERSONAL_PLUS_YEARLY",
  "PERSONAL_PRO_MONTHLY",
  "PERSONAL_PRO_YEARLY",
  "PROFILE_THEME_PACK",
  "CHAT_THEME_PACK",
  "PROMOTION_CREDIT_500",
  "PROMOTION_CREDIT_2000",
  "PROMOTION_CREDIT_10000",
] as const;

export const LEGACY_COMMERCE_PRODUCT_CODES = ["CIRCLE_EXTRA_SLOT"] as const;
export const COMMERCE_PRODUCT_CODES = [
  ...ACTIVE_COMMERCE_PRODUCT_CODES,
  ...LEGACY_COMMERCE_PRODUCT_CODES,
] as const;

export type CommerceProductCode = (typeof COMMERCE_PRODUCT_CODES)[number];
export type ActiveCommerceProductCode =
  (typeof ACTIVE_COMMERCE_PRODUCT_CODES)[number];
export type CommerceBillingPeriod = "none" | "month" | "year";

export type CommerceCatalogDefinition = {
  code: ActiveCommerceProductCode;
  name: string;
  description: string;
  kind: "personal_subscription" | "one_time";
  entitlementKey: string;
  entitlementQuantity: number;
  requiresVerifiedOrganization: false;
  billingPeriod: CommerceBillingPeriod;
  amountMinor: number;
};

export const COMMERCE_CATALOG: CommerceCatalogDefinition[] = [
  {
    code: "PERSONAL_PLUS_MONTHLY",
    name: "Plus 月度方案",
    description: "高级外观、更高草稿与收藏整理容量，以及多内容数据对比。",
    kind: "personal_subscription",
    entitlementKey: "personal.plus",
    entitlementQuantity: 1,
    requiresVerifiedOrganization: false,
    billingPeriod: "month",
    amountMinor: 900,
  },
  {
    code: "PERSONAL_PLUS_YEARLY",
    name: "Plus 年度方案",
    description: "Plus 全部权益按年开通；认证、管理权和自然排序不受影响。",
    kind: "personal_subscription",
    entitlementKey: "personal.plus",
    entitlementQuantity: 1,
    requiresVerifiedOrganization: false,
    billingPeriod: "year",
    amountMinor: 8800,
  },
  {
    code: "PERSONAL_PRO_MONTHLY",
    name: "Pro 月度方案",
    description: "全部高级主题、最高容量、报表导出与每月推广展示额度。",
    kind: "personal_subscription",
    entitlementKey: "personal.pro",
    entitlementQuantity: 1,
    requiresVerifiedOrganization: false,
    billingPeriod: "month",
    amountMinor: 1900,
  },
  {
    code: "PERSONAL_PRO_YEARLY",
    name: "Pro 年度方案",
    description: "Pro 全部权益按年开通；推广仍需审核并显著标注。",
    kind: "personal_subscription",
    entitlementKey: "personal.pro",
    entitlementQuantity: 1,
    requiresVerifiedOrganization: false,
    billingPeriod: "year",
    amountMinor: 18800,
  },
  {
    code: "PROFILE_THEME_PACK",
    name: "个人主页主题包",
    description: "永久解锁一组主页外观，不改变内容分发和认证状态。",
    kind: "one_time",
    entitlementKey: "profile.theme_pack",
    entitlementQuantity: 1,
    requiresVerifiedOrganization: false,
    billingPeriod: "none",
    amountMinor: 600,
  },
  {
    code: "CHAT_THEME_PACK",
    name: "聊天主题包",
    description: "永久解锁一组聊天外观，不改变消息优先级。",
    kind: "one_time",
    entitlementKey: "chat.theme_pack",
    entitlementQuantity: 1,
    requiresVerifiedOrganization: false,
    billingPeriod: "none",
    amountMinor: 600,
  },
  {
    code: "PROMOTION_CREDIT_500",
    name: "500 次推广展示",
    description: "购买额度长期有效；只用于审核通过的本人帖子。",
    kind: "one_time",
    entitlementKey: "promotion.credit",
    entitlementQuantity: 500,
    requiresVerifiedOrganization: false,
    billingPeriod: "none",
    amountMinor: 500,
  },
  {
    code: "PROMOTION_CREDIT_2000",
    name: "2,000 次推广展示",
    description: "按有效展示扣减，取消或欠投时释放未使用额度。",
    kind: "one_time",
    entitlementKey: "promotion.credit",
    entitlementQuantity: 2_000,
    requiresVerifiedOrganization: false,
    billingPeriod: "none",
    amountMinor: 1800,
  },
  {
    code: "PROMOTION_CREDIT_10000",
    name: "10,000 次推广展示",
    description: "推广与自然推荐隔离，并始终显示“推广”标签。",
    kind: "one_time",
    entitlementKey: "promotion.credit",
    entitlementQuantity: 10_000,
    requiresVerifiedOrganization: false,
    billingPeriod: "none",
    amountMinor: 6800,
  },
];

export type CommerceOrderViewModel = {
  id: string;
  productCode: string;
  productName: string;
  status: string;
  amountMinor: number;
  currency: string;
  provider: "mock" | "future";
  organizationId: string | null;
  createdAt: string;
  paidAt: string | null;
  testMode: boolean;
};
