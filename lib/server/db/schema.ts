import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { campusPlaces } from "./campus-place-schema";

export { campusPlaces } from "./campus-place-schema";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
};

export const auditStatusEnum = pgEnum("audit_status", [
  "pending",
  "approved",
  "rejected",
  "hidden",
]);
export const visibilityEnum = pgEnum("visibility", [
  "public",
  "followers",
  "private",
]);
export const genderEnum = pgEnum("profile_gender", [
  "male",
  "female",
  "other",
  "unspecified",
]);
export const campusAccessStatusEnum = pgEnum("campus_access_status", [
  "unverified",
  "pending",
  "needs_changes",
  "approved",
  "rejected",
  "revoked",
]);
export const postTypeEnum = pgEnum("post_type", [
  "daily",
  "circle",
  "market",
  "errand",
  "skills",
  "buddy",
  "lost",
  "treehole",
]);
export const conversationTypeEnum = pgEnum("conversation_type", [
  "dm",
  "group",
]);
export const mediaStatusEnum = pgEnum("media_status", [
  "pending",
  "ready",
  "failed",
  "deleted",
]);
export const workflowStatusEnum = pgEnum("workflow_status", [
  "pending",
  "active",
  "awaiting_confirmation",
  "completed",
  "cancelled",
]);
export const reportStatusEnum = pgEnum("report_status", [
  "received",
  "in_review",
  "resolved",
  "dismissed",
]);
export const reportTargetTypeEnum = pgEnum("report_target_type", [
  "post",
  "comment",
  "user",
  "message",
  "circle",
  "organization",
  "transaction",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  legacyId: text("legacy_id").unique(),
  email: text("email").notNull().unique(),
  handle: text("handle").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  campusEmailVerified: boolean("campus_email_verified")
    .default(false)
    .notNull(),
  campusAccessStatus: campusAccessStatusEnum("campus_access_status")
    .default("unverified")
    .notNull(),
  requiresPasswordReset: boolean("requires_password_reset")
    .default(false)
    .notNull(),
  lifecycleStatus: text("lifecycle_status")
    .$type<"active" | "pending_deletion" | "deleted">()
    .default("active")
    .notNull(),
  deletionRequestedAt: timestamp("deletion_requested_at", { withTimezone: true }),
  deletionDueAt: timestamp("deletion_due_at", { withTimezone: true }),
  deletionCompletedAt: timestamp("deletion_completed_at", { withTimezone: true }),
  ...timestamps,
});

export const capabilityPolicies = pgTable("capability_policies", {
  key: text("key").primaryKey(),
  enabled: boolean("enabled").default(true).notNull(),
  minimumTrust: text("minimum_trust")
    .$type<"account" | "campus_verified">()
    .default("account")
    .notNull(),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedByStaffId: uuid("updated_by_staff_id").references(
    () => staffAccounts.id,
    { onDelete: "set null" },
  ),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  nickname: text("nickname").notNull(),
  initials: text("initials").notNull(),
  bio: text("bio").default("").notNull(),
  college: text("college").default("").notNull(),
  year: text("year").default("").notNull(),
  major: text("major"),
  studyStage: text("study_stage")
    .$type<"undergraduate" | "graduate" | "other" | "unspecified">()
    .default("unspecified")
    .notNull(),
  gender: genderEnum("gender").default("unspecified").notNull(),
  birthDate: text("birth_date"),
  hometown: text("hometown"),
  currentRegion: text("current_region"),
  campusLocation: text("campus_location"),
  mbti: text("mbti"),
  interests: jsonb("interests").$type<string[]>().default([]).notNull(),
  languages: jsonb("languages").$type<string[]>().default([]).notNull(),
  canHelp: jsonb("can_help").$type<string[]>().default([]).notNull(),
  currentStatus: text("current_status"),
  socialGoal: text("social_goal"),
  // Explicit foreign keys give media deletion the same KEY SHARE protection as
  // the join tables: a concurrent reference writer blocks on the asset row.
  avatarMediaId: uuid("avatar_media_id").references(() => mediaAssets.id, {
    onDelete: "set null",
  }),
  coverMediaId: uuid("cover_media_id").references(() => mediaAssets.id, {
    onDelete: "set null",
  }),
  primaryBadgeId: text("primary_badge_id"),
  auditStatus: auditStatusEnum("audit_status").default("approved").notNull(),
  ...timestamps,
});

export const profilePrivateDetails = pgTable("profile_private_details", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  encryptedPayload: text("encrypted_payload").notNull(),
  iv: text("iv").notNull(),
  authTag: text("auth_tag").notNull(),
  keyVersion: integer("key_version").default(1).notNull(),
  ...timestamps,
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    audience: text("audience")
      .$type<"community" | "staff" | "mobile">()
      .default("community")
      .notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("sessions_user_idx").on(table.userId),
    index("sessions_user_audience_idx").on(table.userId, table.audience),
    index("sessions_expires_idx").on(table.expiresAt),
  ],
);

export const staffAccounts = pgTable(
  "staff_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyUserId: uuid("legacy_user_id")
      .unique()
      .references(() => users.id, { onDelete: "set null" }),
    email: text("email").notNull().unique(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").$type<"owner" | "reviewer">().notNull(),
    status: text("status")
      .$type<"active" | "disabled" | "pending_activation">()
      .default("pending_activation")
      .notNull(),
    requiresPasswordReset: boolean("requires_password_reset")
      .default(true)
      .notNull(),
    failedLoginCount: integer("failed_login_count").default(0).notNull(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    lastPasswordChangeAt: timestamp("last_password_change_at", {
      withTimezone: true,
    }),
    createdByStaffId: uuid("created_by_staff_id"),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    disabledReason: text("disabled_reason").default("").notNull(),
    ...timestamps,
  },
  (table) => [
    index("staff_accounts_role_status_idx").on(table.role, table.status),
    index("staff_accounts_locked_idx").on(table.lockedUntil),
  ],
);

export const staffSessions = pgTable(
  "staff_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffAccountId: uuid("staff_account_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    idleExpiresAt: timestamp("idle_expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    reauthenticatedAt: timestamp("reauthenticated_at", { withTimezone: true }),
    mfaVerifiedAt: timestamp("mfa_verified_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("staff_sessions_account_idx").on(table.staffAccountId),
    index("staff_sessions_expiry_idx").on(
      table.expiresAt,
      table.idleExpiresAt,
      table.revokedAt,
    ),
  ],
);

export const staffMfaCredentials = pgTable(
  "staff_mfa_credentials",
  {
    staffAccountId: uuid("staff_account_id")
      .primaryKey()
      .references(() => staffAccounts.id, { onDelete: "cascade" }),
    encryptedSecret: text("encrypted_secret").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    keyVersion: integer("key_version").default(1).notNull(),
    lastAcceptedCounter: text("last_accepted_counter"),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }),
    resetAt: timestamp("reset_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [index("staff_mfa_enrolled_idx").on(table.enrolledAt)],
);

export const staffMfaRecoveryCodes = pgTable(
  "staff_mfa_recovery_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffAccountId: uuid("staff_account_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("staff_mfa_recovery_hash_idx").on(
      table.staffAccountId,
      table.codeHash,
    ),
    index("staff_mfa_recovery_active_idx").on(
      table.staffAccountId,
      table.consumedAt,
    ),
  ],
);

export const staffMfaChallenges = pgTable(
  "staff_mfa_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffAccountId: uuid("staff_account_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "cascade" }),
    purpose: text("purpose")
      .$type<"login" | "enrollment" | "reauthentication">()
      .notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    attemptCount: integer("attempt_count").default(0).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("staff_mfa_challenge_account_idx").on(
      table.staffAccountId,
      table.purpose,
      table.expiresAt,
    ),
  ],
);

export const staffCaptchaChallenges = pgTable(
  "staff_captcha_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    purpose: text("purpose")
      .$type<"login" | "privacy_access" | "runtime_change">()
      .default("login")
      .notNull(),
    answerHash: text("answer_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    failed: boolean("failed").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("staff_captcha_expiry_idx").on(table.expiresAt, table.usedAt)],
);

export const registrationChallenges = pgTable(
  "registration_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    failedAttempts: integer("failed_attempts").default(0).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    proofHash: text("proof_hash"),
    proofExpiresAt: timestamp("proof_expires_at", { withTimezone: true }),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    completedUserId: uuid("completed_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (table) => [
    index("registration_challenge_email_idx").on(
      table.email,
      table.createdAt,
    ),
    index("registration_challenge_expiry_idx").on(
      table.expiresAt,
      table.consumedAt,
    ),
  ],
);

export const verificationCodes = pgTable(
  "verification_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind")
      .$type<"email" | "password_reset" | "campus_email">()
      .notNull(),
    target: text("target"),
    codeHash: text("code_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("verification_user_kind_idx").on(table.userId, table.kind)],
);

export type EmailDeliveryPurpose =
  | "account"
  | "campus_identity"
  | "password_reset"
  | "security"
  | "deletion"
  | "mfa";

export type EmailDeliveryStatus =
  | "requested"
  | "accepted"
  | "sent"
  | "delivered"
  | "delayed"
  | "bounced"
  | "failed"
  | "suppressed"
  | "complained";

export const emailDeliveries = pgTable(
  "email_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    purpose: text("purpose").$type<EmailDeliveryPurpose>().notNull(),
    provider: text("provider").notNull(),
    recipientDomain: text("recipient_domain").notNull(),
    recipientMasked: text("recipient_masked").notNull(),
    recipientHash: text("recipient_hash").notNull(),
    idempotencyKeyHash: text("idempotency_key_hash").notNull(),
    providerMessageId: text("provider_message_id"),
    /** Audit trail: which providers were attempted, in order, e.g. "tencent_ses;resend". */
    providerAttempts: text("provider_attempts"),
    /** Audit trail: why the fallback provider was used (primary failure code). */
    fallbackReason: text("fallback_reason"),
    status: text("status")
      .$type<EmailDeliveryStatus>()
      .default("requested")
      .notNull(),
    failureReason: text("failure_reason"),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    lastEventAt: timestamp("last_event_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("email_deliveries_idempotency_idx").on(
      table.idempotencyKeyHash,
    ),
    uniqueIndex("email_deliveries_provider_message_idx")
      .on(table.providerMessageId)
      .where(sql`${table.providerMessageId} is not null`),
    index("email_deliveries_recipient_created_idx").on(
      table.recipientHash,
      table.createdAt,
    ),
    index("email_deliveries_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);

export const emailDeliveryEvents = pgTable(
  "email_delivery_events",
  {
    providerEventId: text("provider_event_id").primaryKey(),
    deliveryId: uuid("delivery_id").references(() => emailDeliveries.id, {
      onDelete: "set null",
    }),
    providerMessageId: text("provider_message_id").notNull(),
    eventType: text("event_type").$type<EmailDeliveryStatus>().notNull(),
    reason: text("reason"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("email_delivery_events_message_idx").on(
      table.providerMessageId,
      table.occurredAt,
    ),
    index("email_delivery_events_delivery_idx").on(
      table.deliveryId,
      table.occurredAt,
    ),
  ],
);

export const accountDeletionRequests = pgTable(
  "account_deletion_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: text("status")
      .$type<"pending" | "cancelled" | "held" | "processing" | "completed">()
      .default("pending")
      .notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    holdReason: text("hold_reason").default("").notNull(),
    // keep: 公开内容与图片原样保留，作者匿名化；delete: 图片从内容中摘除并物理删除，文字保留。
    mediaPolicy: text("media_policy")
      .$type<"keep" | "delete">()
      .default("keep")
      .notNull(),
    policySnapshot: jsonb("policy_snapshot")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("account_deletion_active_user_idx")
      .on(table.userId)
      .where(sql`${table.status} in ('pending', 'held', 'processing')`),
    index("account_deletion_due_idx").on(table.status, table.dueAt),
  ],
);

export const accountDataHolds = pgTable(
  "account_data_holds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: text("kind").$type<"legal" | "moderation" | "security">().notNull(),
    reason: text("reason").notNull(),
    createdByStaffId: uuid("created_by_staff_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "restrict" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [index("account_data_holds_active_idx").on(table.userId, table.releasedAt)],
);

export const dataExportRequests = pgTable(
  "data_export_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: text("status")
      .$type<"pending" | "processing" | "ready" | "expired" | "failed">()
      .default("pending")
      .notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    manifest: jsonb("manifest")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    downloadedAt: timestamp("downloaded_at", { withTimezone: true }),
    failureCode: text("failure_code"),
    ...timestamps,
  },
  (table) => [
    index("data_export_user_requested_idx").on(table.userId, table.requestedAt),
    index("data_export_expiry_idx").on(table.status, table.expiresAt),
  ],
);

export const backgroundJobRuns = pgTable(
  "background_job_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobKey: text("job_key").notNull(),
    runKey: text("run_key").notNull().unique(),
    status: text("status")
      .$type<"running" | "succeeded" | "failed">()
      .default("running")
      .notNull(),
    metrics: jsonb("metrics")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    errorCategory: text("error_category"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [index("background_job_key_started_idx").on(table.jobKey, table.startedAt)],
);

/** Durable, coalesced work caused by committed content changes. */
export const contentReconciliationJobs = pgTable(
  "content_reconciliation_jobs",
  {
    kind: text("kind").$type<"user" | "media">().notNull(),
    subjectId: uuid("subject_id").notNull(),
    revision: uuid("revision").notNull(),
    claimToken: uuid("claim_token"),
    claimUntil: timestamp("claim_until", { withTimezone: true }),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).defaultNow().notNull(),
    attempts: integer("attempts").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.kind, table.subjectId] }),
    index("content_reconciliation_due_idx").on(table.nextAttemptAt, table.createdAt),
  ],
);

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text("key").primaryKey(),
  count: integer("count").default(0).notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  theme: text("theme")
    .$type<"sunrise" | "night" | "ocean" | "kapok" | "library" | "jade" | "violet" | "citrus" | "aurora" | "ink">()
    .default("sunrise")
    .notNull(),
  feedLayout: text("feed_layout")
    .$type<"comfortable" | "compact">()
    .default("comfortable")
    .notNull(),
  privacy: jsonb("privacy")
    .$type<Record<string, boolean | string | Record<string, string>>>()
    .default({})
    .notNull(),
  mutedSources: jsonb("muted_sources").$type<string[]>().default([]).notNull(),
  mutedTypes: jsonb("muted_types").$type<string[]>().default([]).notNull(),
  ...timestamps,
});

export const circles = pgTable(
  "circles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    ownerId: uuid("owner_id").references(() => users.id, {
      onDelete: "set null",
    }),
    category: text("category").notNull(),
    official: boolean("official").default(false).notNull(),
    visibility: visibilityEnum("visibility").default("public").notNull(),
    auditStatus: auditStatusEnum("audit_status").default("approved").notNull(),
    lifecycleStatus: text("lifecycle_status")
      .$type<"active" | "archived">()
      .default("active")
      .notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archiveReason: text("archive_reason").default("").notNull(),
    // See the profile avatar note: this FK is what lets cleanup exclude a
    // concurrent avatar upload from a deletion pass.
    avatarMediaId: uuid("avatar_media_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (table) => [
    index("circles_discovery_lifecycle_idx").on(
      table.lifecycleStatus,
      table.auditStatus,
      table.visibility,
      table.createdAt,
    ),
    index("circles_owner_lifecycle_idx").on(
      table.ownerId,
      table.lifecycleStatus,
      table.auditStatus,
    ),
  ],
);

export const circleMembers = pgTable(
  "circle_members",
  {
    circleId: uuid("circle_id")
      .notNull()
      .references(() => circles.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role")
      .$type<"owner" | "admin" | "member">()
      .default("member")
      .notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.circleId, table.userId] }),
    index("circle_members_user_idx").on(table.userId),
  ],
);

export const circleContributionEvents = pgTable(
  "circle_contribution_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    circleId: uuid("circle_id").notNull().references(() => circles.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    eventKey: text("event_key").notNull().unique(),
    type: text("type").$type<"check_in" | "approved_post" | "valid_comment">().notNull(),
    points: integer("points").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    index("circle_contribution_user_created_idx").on(table.userId, table.occurredAt),
    index("circle_contribution_circle_created_idx").on(table.circleId, table.occurredAt),
  ],
);

export const circleOwnershipTransfers = pgTable(
  "circle_ownership_transfers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    circleId: uuid("circle_id").notNull().references(() => circles.id, { onDelete: "cascade" }),
    fromOwnerId: uuid("from_owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    acceptedById: uuid("accepted_by_id").references(() => users.id, { onDelete: "set null" }),
    status: text("status").$type<"pending" | "completed" | "cancelled">().default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("circle_transfer_circle_status_idx").on(table.circleId, table.status)],
);

export const circleOwnershipInvitations = pgTable(
  "circle_ownership_invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    transferId: uuid("transfer_id").notNull().references(() => circleOwnershipTransfers.id, { onDelete: "cascade" }),
    candidateUserId: uuid("candidate_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: text("status").$type<"pending" | "accepted" | "declined" | "cancelled">().default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("circle_transfer_candidate_idx").on(table.transferId, table.candidateUserId),
    index("circle_invitation_candidate_status_idx").on(table.candidateUserId, table.status),
  ],
);

export const capabilityEntitlements = pgTable(
  "capability_entitlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    scopeType: text("scope_type")
      .$type<"user" | "organization">()
      .default("user")
      .notNull(),
    scopeId: text("scope_id"),
    quantity: integer("quantity").default(1).notNull(),
    source: text("source").$type<"admin" | "campaign" | "future_purchase">().notNull(),
    sourceId: text("source_id"),
    grantKey: text("grant_key").unique(),
    grantedBy: uuid("granted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    grantedByStaffId: uuid("granted_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    reason: text("reason").default("").notNull(),
    status: text("status").$type<"active" | "revoked" | "expired">().default("active").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: text("revoked_reason").default("").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("capability_entitlement_user_key_idx").on(
      table.userId,
      table.key,
      table.status,
    ),
    index("capability_entitlement_scope_idx").on(
      table.scopeType,
      table.scopeId,
      table.key,
      table.status,
    ),
  ],
);

export const capabilityEntitlementAuditLogs = pgTable(
  "capability_entitlement_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entitlementId: uuid("entitlement_id")
      .notNull()
      .references(() => capabilityEntitlements.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorStaffId: uuid("actor_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    action: text("action").notNull(),
    reason: text("reason").default("").notNull(),
    before: jsonb("before").$type<Record<string, unknown>>().default({}).notNull(),
    after: jsonb("after").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("capability_entitlement_audit_idx").on(
      table.entitlementId,
      table.createdAt,
    ),
  ],
);

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    initials: text("initials").notNull(),
    bio: text("bio").default("").notNull(),
    avatarMediaId: uuid("avatar_media_id"),
    coverMediaId: uuid("cover_media_id"),
    status: text("status")
      .$type<"pending" | "active" | "suspended" | "revoked">()
      .default("pending")
      .notNull(),
    official: boolean("official").default(false).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("organizations_status_updated_idx").on(table.status, table.updatedAt),
  ],
);

export const organizationMembers = pgTable(
  "organization_members",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role")
      .$type<"owner" | "admin" | "editor">()
      .default("editor")
      .notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.userId] }),
    index("organization_members_user_idx").on(table.userId),
  ],
);

export const communityAccounts = pgTable(
  "community_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    kind: text("kind").$type<"person" | "entity">().notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    status: text("status")
      .$type<"active" | "suspended" | "closed">()
      .default("active")
      .notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("community_accounts_user_idx")
      .on(table.userId)
      .where(sql`${table.userId} is not null`),
    uniqueIndex("community_accounts_organization_idx")
      .on(table.organizationId)
      .where(sql`${table.organizationId} is not null`),
    check(
      "community_accounts_subject_check",
      sql`(${table.kind} = 'person' and ${table.userId} is not null and ${table.organizationId} is null) or (${table.kind} = 'entity' and ${table.organizationId} is not null and ${table.userId} is null)`,
    ),
  ],
);

export const posts = pgTable(
  "posts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    authorAccountId: uuid("author_account_id").references(
      () => communityAccounts.id,
      { onDelete: "set null" },
    ),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    circleId: uuid("circle_id").references(() => circles.id, {
      onDelete: "set null",
    }),
    campusPlaceId: uuid("campus_place_id").references(() => campusPlaces.id, {
      onDelete: "set null",
    }),
    type: postTypeEnum("type").notNull(),
    title: text("title").notNull(),
    summary: text("summary").default("").notNull(),
    body: text("body").default("").notNull(),
    tags: jsonb("tags").$type<string[]>().default([]).notNull(),
    featureData: jsonb("feature_data")
      .$type<Record<string, string | number | boolean | string[] | null>>()
      .default({})
      .notNull(),
    publicationState: text("publication_state")
      .$type<"draft" | "scheduled" | "published" | "stopped">()
      .default("published")
      .notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    commentPermission: text("comment_permission")
      .$type<"everyone" | "contacts" | "off">()
      .default("everyone")
      .notNull(),
    contentDisclosure: text("content_disclosure")
      .$type<"original" | "repost" | "ai_assisted" | "ai_generated">()
      .default("original")
      .notNull(),
    sourceNote: text("source_note").default("").notNull(),
    coverMediaId: uuid("cover_media_id"),
    locationLabel: text("location_label").default("").notNull(),
    status: text("status").default("active").notNull(),
    visibility: visibilityEnum("visibility").default("public").notNull(),
    auditStatus: auditStatusEnum("audit_status").default("approved").notNull(),
    moderationRiskLevel: text("moderation_risk_level")
      .$type<"LOW" | "MEDIUM" | "HIGH">()
      .default("LOW")
      .notNull(),
    moderationVisibility: text("moderation_visibility")
      .$type<"public" | "limited" | "held" | "removed">()
      .default("public")
      .notNull(),
    moderationRiskScore: integer("moderation_risk_score").default(0).notNull(),
    moderationReasonCodes: jsonb("moderation_reason_codes")
      .$type<string[]>()
      .default([])
      .notNull(),
    moderationRuleVersion: integer("moderation_rule_version").default(1).notNull(),
    moderationEvaluatedAt: timestamp("moderation_evaluated_at", {
      withTimezone: true,
    }),
    searchEligible: boolean("search_eligible").default(true).notNull(),
    recommendationEligible: boolean("recommendation_eligible")
      .default(true)
      .notNull(),
    anonymous: boolean("anonymous").default(false).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("posts_author_created_idx").on(table.authorId, table.createdAt),
    index("posts_author_account_created_idx").on(
      table.authorAccountId,
      table.createdAt,
    ),
    index("posts_publication_schedule_idx").on(
      table.publicationState,
      table.scheduledAt,
    ),
    index("posts_type_created_idx").on(table.type, table.createdAt),
    index("posts_circle_created_idx").on(table.circleId, table.createdAt),
    index("posts_campus_place_type_created_idx").on(
      table.campusPlaceId,
      table.type,
      table.createdAt,
    ),
    index("posts_discovery_eligibility_idx").on(
      table.searchEligible,
      table.recommendationEligible,
      table.moderationVisibility,
      table.createdAt,
    ),
  ],
);

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    objectKey: text("object_key").notNull().unique(),
    publicUrl: text("public_url"),
    purpose: text("purpose").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width"),
    height: integer("height"),
    status: mediaStatusEnum("status").default("pending").notNull(),
    auditStatus: auditStatusEnum("audit_status").default("pending").notNull(),
    ...timestamps,
  },
  (table) => [index("media_owner_idx").on(table.ownerId)],
);

export const postMedia = pgTable(
  "post_media",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.mediaId] }),
    uniqueIndex("post_media_position_idx").on(table.postId, table.position),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    replyToUserId: uuid("reply_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    body: text("body").default("").notNull(),
    auditStatus: auditStatusEnum("audit_status").default("approved").notNull(),
    moderationRiskLevel: text("moderation_risk_level")
      .$type<"LOW" | "MEDIUM" | "HIGH">()
      .default("LOW")
      .notNull(),
    moderationVisibility: text("moderation_visibility")
      .$type<"public" | "limited" | "held" | "removed">()
      .default("public")
      .notNull(),
    moderationRiskScore: integer("moderation_risk_score").default(0).notNull(),
    moderationReasonCodes: jsonb("moderation_reason_codes")
      .$type<string[]>()
      .default([])
      .notNull(),
    moderationRuleVersion: integer("moderation_rule_version").default(1).notNull(),
    moderationEvaluatedAt: timestamp("moderation_evaluated_at", {
      withTimezone: true,
    }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("comments_post_created_idx").on(table.postId, table.createdAt),
  ],
);

export const commentMedia = pgTable(
  "comment_media",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.commentId, table.mediaId] })],
);

// A tombstone survives deletion of a post or comment so a delayed retry cannot
// recreate it. Keys and request bodies are never stored in plaintext here.
export const commentSubmissionRequests = pgTable(
  "comment_submission_requests",
  {
    authorId: uuid("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    keyHash: text("key_hash").notNull(),
    fingerprint: text("fingerprint").notNull(),
    postId: uuid("post_id").notNull(),
    commentId: uuid("comment_id").references(() => comments.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.authorId, table.keyHash] })],
);

export const commentLikes = pgTable(
  "comment_likes",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.commentId, table.userId] }),
    index("comment_likes_user_idx").on(table.userId),
  ],
);

export const postLikes = pgTable(
  "post_likes",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.userId] }),
    index("post_likes_user_idx").on(table.userId),
  ],
);

export const savedPosts = pgTable(
  "saved_posts",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.userId] }),
    index("saved_posts_user_idx").on(table.userId),
  ],
);

export const collectionFolders = pgTable(
  "collection_folders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").default(0).notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("collection_folders_user_name_idx").on(
      table.userId,
      sql`lower(${table.name})`,
    ),
    unique("collection_folders_id_user_unique").on(table.id, table.userId),
    index("collection_folders_user_position_idx").on(table.userId, table.position),
    check("collection_folders_position_check", sql`${table.position} >= 0`),
  ],
);

export const collectionFolderItems = pgTable(
  "collection_folder_items",
  {
    folderId: uuid("folder_id")
      .notNull(),
    postId: uuid("post_id").notNull(),
    userId: uuid("user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.folderId, table.postId] }),
    index("collection_folder_items_post_idx").on(table.postId),
    foreignKey({
      columns: [table.folderId, table.userId],
      foreignColumns: [collectionFolders.id, collectionFolders.userId],
      name: "collection_folder_items_owner_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.postId, table.userId],
      foreignColumns: [savedPosts.postId, savedPosts.userId],
      name: "collection_folder_items_saved_post_fk",
    }).onDelete("cascade"),
  ],
);

export const follows = pgTable(
  "follows",
  {
    followerId: uuid("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followedId: uuid("followed_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.followerId, table.followedId] }),
    index("follows_followed_idx").on(table.followedId),
  ],
);

export const accountFollows = pgTable(
  "account_follows",
  {
    followerAccountId: uuid("follower_account_id")
      .notNull()
      .references(() => communityAccounts.id, { onDelete: "cascade" }),
    followedAccountId: uuid("followed_account_id")
      .notNull()
      .references(() => communityAccounts.id, { onDelete: "cascade" }),
    operatedByUserId: uuid("operated_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.followerAccountId, table.followedAccountId] }),
    index("account_follows_followed_idx").on(table.followedAccountId),
    check(
      "account_follows_not_self_check",
      sql`${table.followerAccountId} <> ${table.followedAccountId}`,
    ),
  ],
);

export const postCoauthors = pgTable(
  "post_coauthors",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => communityAccounts.id, { onDelete: "cascade" }),
    invitedByUserId: uuid("invited_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status")
      .$type<"pending" | "accepted" | "declined" | "left" | "cancelled">()
      .default("pending")
      .notNull(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.accountId] }),
    index("post_coauthors_account_status_idx").on(table.accountId, table.status),
  ],
);

export const postScheduleExecutions = pgTable(
  "post_schedule_executions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: text("status")
      .$type<"pending" | "published" | "held" | "cancelled">()
      .default("pending")
      .notNull(),
    resultNote: text("result_note").default("").notNull(),
    executedAt: timestamp("executed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("post_schedule_post_idx").on(table.postId),
    index("post_schedule_due_status_idx").on(table.status, table.dueAt),
  ],
);

export const contactPreferences = pgTable(
  "contact_preferences",
  {
    viewerId: uuid("viewer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    contactUserId: uuid("contact_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    remarkName: text("remark_name"),
    pinned: boolean("pinned").default(false).notNull(),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.viewerId, table.contactUserId] }),
    index("contact_preferences_contact_idx").on(table.contactUserId),
  ],
);

export const blocks = pgTable(
  "blocks",
  {
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: uuid("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.blockerId, table.blockedId] })],
);

export const accountBlocks = pgTable(
  "account_blocks",
  {
    blockerAccountId: uuid("blocker_account_id")
      .notNull()
      .references(() => communityAccounts.id, { onDelete: "cascade" }),
    blockedAccountId: uuid("blocked_account_id")
      .notNull()
      .references(() => communityAccounts.id, { onDelete: "cascade" }),
    operatedByUserId: uuid("operated_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerAccountId, table.blockedAccountId] }),
    check(
      "account_blocks_not_self_check",
      sql`${table.blockerAccountId} <> ${table.blockedAccountId}`,
    ),
  ],
);

export const moderationCases = pgTable(
  "moderation_cases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    source: text("source")
      .$type<"report" | "staff_review">()
      .default("report")
      .notNull(),
    targetType: reportTargetTypeEnum("target_type").notNull(),
    targetId: text("target_id").notNull(),
    targetOwnerId: uuid("target_owner_id").references(() => users.id, {
      onDelete: "set null",
    }),
    targetTitle: text("target_title").default("").notNull(),
    status: text("status")
      .$type<"open" | "in_review" | "actioned" | "no_violation">()
      .default("open")
      .notNull(),
    assignedTo: uuid("assigned_to").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedStaffId: uuid("assigned_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    snapshot: jsonb("snapshot")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    version: integer("version").default(1).notNull(),
    firstReportedAt: timestamp("first_reported_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastReportedAt: timestamp("last_reported_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("moderation_cases_status_updated_idx").on(
      table.status,
      table.updatedAt,
    ),
    index("moderation_cases_target_idx").on(table.targetType, table.targetId),
    uniqueIndex("moderation_cases_active_target_idx")
      .on(table.targetType, table.targetId)
      .where(sql`${table.status} in ('open', 'in_review')`),
  ],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: uuid("case_id").references(() => moderationCases.id, {
      onDelete: "set null",
    }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: reportTargetTypeEnum("target_type").notNull(),
    targetId: text("target_id").notNull(),
    targetTitle: text("target_title").default("").notNull(),
    targetSnapshot: jsonb("target_snapshot")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    reason: text("reason").notNull(),
    detail: text("detail").default("").notNull(),
    status: reportStatusEnum("status").default("received").notNull(),
    handlingNote: text("handling_note").default("").notNull(),
    handledBy: uuid("handled_by").references(() => users.id, {
      onDelete: "set null",
    }),
    handledByStaffId: uuid("handled_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("reports_reporter_created_idx").on(
      table.reporterId,
      table.createdAt,
    ),
    index("reports_status_created_idx").on(table.status, table.createdAt),
    index("reports_target_idx").on(table.targetType, table.targetId),
    index("reports_case_created_idx").on(table.caseId, table.createdAt),
  ],
);

export const moderationActions = pgTable(
  "moderation_actions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: uuid("case_id").references(() => moderationCases.id, {
      onDelete: "set null",
    }),
    supersedesActionId: uuid("supersedes_action_id"),
    targetType: reportTargetTypeEnum("target_type").notNull(),
    targetId: text("target_id").notNull(),
    subjectUserId: uuid("subject_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actionType: text("action_type")
      .$type<
        | "content_hide"
        | "content_remove"
        | "user_warning"
        | "posting_restrict"
        | "dm_restrict"
        | "account_suspend"
        | "circle_freeze"
        | "organization_freeze"
      >()
      .notNull(),
    status: text("status")
      .$type<"active" | "revoked" | "expired">()
      .default("active")
      .notNull(),
    reasonCode: text("reason_code").notNull(),
    userMessage: text("user_message").notNull(),
    internalNote: text("internal_note").default("").notNull(),
    previousState: jsonb("previous_state")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "restrict",
    }),
    createdByStaffId: uuid("created_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "restrict" },
    ),
    revokedBy: uuid("revoked_by").references(() => users.id, {
      onDelete: "set null",
    }),
    revokedByStaffId: uuid("revoked_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokeReason: text("revoke_reason").default("").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    ...timestamps,
  },
  (table) => [
    index("moderation_actions_subject_status_idx").on(
      table.subjectUserId,
      table.status,
      table.expiresAt,
    ),
    index("moderation_actions_target_created_idx").on(
      table.targetType,
      table.targetId,
      table.createdAt,
    ),
    index("moderation_actions_case_created_idx").on(
      table.caseId,
      table.createdAt,
    ),
  ],
);

export const moderationAppeals = pgTable(
  "moderation_appeals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actionId: uuid("action_id")
      .notNull()
      .references(() => moderationActions.id, { onDelete: "restrict" }),
    appellantId: uuid("appellant_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    statement: text("statement").notNull(),
    status: text("status")
      .$type<"submitted" | "in_review" | "upheld" | "adjusted" | "overturned">()
      .default("submitted")
      .notNull(),
    reviewerId: uuid("reviewer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewerStaffId: uuid("reviewer_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    decisionNote: text("decision_note").default("").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("moderation_appeals_action_appellant_idx").on(
      table.actionId,
      table.appellantId,
    ),
    index("moderation_appeals_status_submitted_idx").on(
      table.status,
      table.submittedAt,
    ),
  ],
);

export const moderationAuditLogs = pgTable(
  "moderation_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: uuid("case_id").references(() => moderationCases.id, {
      onDelete: "set null",
    }),
    actionId: uuid("action_id").references(() => moderationActions.id, {
      onDelete: "set null",
    }),
    appealId: uuid("appeal_id").references(() => moderationAppeals.id, {
      onDelete: "set null",
    }),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    actorStaffId: uuid("actor_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "restrict" },
    ),
    eventType: text("event_type").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    detail: jsonb("detail")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    note: text("note").default("").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("moderation_audit_case_created_idx").on(
      table.caseId,
      table.createdAt,
    ),
    index("moderation_audit_entity_created_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt,
    ),
  ],
);

export const conversations = pgTable("conversations", {
  id: uuid("id").defaultRandom().primaryKey(),
  legacyId: text("legacy_id").unique(),
  type: conversationTypeEnum("type").notNull(),
  dmPairKey: text("dm_pair_key"),
  circleId: uuid("circle_id").references(() => circles.id, {
    onDelete: "cascade",
  }),
  title: text("title"),
  contextType: text("context_type").$type<"buddy">(),
  contextId: uuid("context_id"),
  requestStatus: text("request_status")
    .$type<"accepted" | "pending" | "rejected">()
    .default("accepted")
    .notNull(),
  requestedById: uuid("requested_by_id").references(() => users.id, {
    onDelete: "set null",
  }),
  requestedByAccountId: uuid("requested_by_account_id").references(
    () => communityAccounts.id,
    { onDelete: "set null" },
  ),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  uniqueIndex("conversation_dm_pair_idx")
    .on(table.dmPairKey)
    .where(sql`${table.type} = 'dm' and ${table.dmPairKey} is not null`),
  uniqueIndex("conversation_circle_group_idx").on(table.circleId),
  uniqueIndex("conversation_context_idx")
    .on(table.contextType, table.contextId)
    .where(sql`${table.contextType} is not null and ${table.contextId} is not null`),
]);

export const conversationMembers = pgTable(
  "conversation_members",
  {
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadMessageId: uuid("last_read_message_id"),
    muted: boolean("muted").default(false).notNull(),
    pinned: boolean("pinned").default(false).notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.userId] }),
    index("conversation_members_user_idx").on(table.userId),
  ],
);

export const conversationAccountMembers = pgTable(
  "conversation_account_members",
  {
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => communityAccounts.id, { onDelete: "cascade" }),
    addedByUserId: uuid("added_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.accountId] }),
    index("conversation_account_members_account_idx").on(table.accountId),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    senderAccountId: uuid("sender_account_id").references(
      () => communityAccounts.id,
      { onDelete: "set null" },
    ),
    kind: text("kind")
      .$type<"text" | "image" | "quote" | "system" | "task" | "content">()
      .default("text")
      .notNull(),
    body: text("body").default("").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    replyToMessageId: uuid("reply_to_message_id"),
    idempotencyKey: text("idempotency_key"),
    auditStatus: auditStatusEnum("audit_status").default("approved").notNull(),
    recalledAt: timestamp("recalled_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("messages_conversation_created_idx").on(
      table.conversationId,
      table.createdAt,
    ),
    index("messages_sender_account_created_idx").on(
      table.senderAccountId,
      table.createdAt,
    ),
    uniqueIndex("messages_sender_idempotency_idx").on(
      table.senderId,
      table.idempotencyKey,
    ),
  ],
);

export const staffPrivacyAccessGrants = pgTable(
  "staff_privacy_access_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    staffAccountId: uuid("staff_account_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "restrict" }),
    targetUserId: uuid("target_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    reauthenticatedAt: timestamp("reauthenticated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("staff_privacy_grant_staff_target_idx").on(
      table.staffAccountId,
      table.targetUserId,
      table.expiresAt,
    ),
  ],
);

export const staffPrivacyAccessLogs = pgTable(
  "staff_privacy_access_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => staffPrivacyAccessGrants.id, { onDelete: "restrict" }),
    staffAccountId: uuid("staff_account_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "restrict" }),
    targetUserId: uuid("target_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    action: text("action")
      .$type<"grant" | "list" | "open" | "page">()
      .notNull(),
    cursor: text("cursor"),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("staff_privacy_log_staff_created_idx").on(
      table.staffAccountId,
      table.createdAt,
    ),
    index("staff_privacy_log_target_created_idx").on(
      table.targetUserId,
      table.createdAt,
    ),
  ],
);

export const staffCaseConversationGrants = pgTable(
  "staff_case_conversation_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: uuid("case_id")
      .notNull()
      .references(() => moderationCases.id, { onDelete: "restrict" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "restrict" }),
    staffAccountId: uuid("staff_account_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "restrict" }),
    staffSessionId: uuid("staff_session_id").notNull(),
    reason: text("reason").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("staff_case_conversation_grant_scope_idx").on(
      table.caseId,
      table.conversationId,
      table.staffAccountId,
      table.staffSessionId,
      table.expiresAt,
    ),
  ],
);

export const staffCaseConversationAccessLogs = pgTable(
  "staff_case_conversation_access_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => staffCaseConversationGrants.id, {
        onDelete: "restrict",
      }),
    caseId: uuid("case_id")
      .notNull()
      .references(() => moderationCases.id, { onDelete: "restrict" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "restrict" }),
    staffAccountId: uuid("staff_account_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "restrict" }),
    action: text("action").$type<"grant" | "open" | "page">().notNull(),
    cursor: text("cursor"),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("staff_case_conversation_log_case_created_idx").on(
      table.caseId,
      table.createdAt,
    ),
    index("staff_case_conversation_log_staff_created_idx").on(
      table.staffAccountId,
      table.createdAt,
    ),
  ],
);

export const messageReactions = pgTable(
  "message_reactions",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.userId, table.emoji] }),
    index("message_reactions_message_idx").on(table.messageId),
  ],
);

export const messageMedia = pgTable(
  "message_media",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (table) => [primaryKey({ columns: [table.messageId, table.mediaId] })],
);

export const messageMentions = pgTable(
  "message_mentions",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.userId] }),
    index("message_mentions_user_idx").on(table.userId),
  ],
);

export const workflowRecords = pgTable(
  "workflow_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    participantId: uuid("participant_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: workflowStatusEnum("status").default("pending").notNull(),
    stage: text("stage").default("legacy").notNull(),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    version: integer("version").default(1).notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledById: uuid("cancelled_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    cancelReason: text("cancel_reason").default("").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    ...timestamps,
  },
  (table) => [
    index("workflow_owner_status_idx").on(table.ownerId, table.status),
    index("workflow_participant_status_idx").on(
      table.participantId,
      table.status,
    ),
    index("workflow_entity_status_idx").on(
      table.entityType,
      table.entityId,
      table.status,
    ),
    index("workflow_conversation_idx").on(table.conversationId),
    uniqueIndex("workflow_active_entity_participant_idx")
      .on(table.entityType, table.entityId, table.participantId)
      .where(sql`${table.status} in ('pending', 'active', 'awaiting_confirmation')`),
  ],
);

export const workflowEvents = pgTable(
  "workflow_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflowRecords.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    fromStage: text("from_stage"),
    toStage: text("to_stage").notNull(),
    reason: text("reason").default("").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("workflow_events_workflow_created_idx").on(
      table.workflowId,
      table.createdAt,
    ),
    index("workflow_events_actor_created_idx").on(
      table.actorId,
      table.createdAt,
    ),
  ],
);

export const workflowConfirmations = pgTable(
  "workflow_confirmations",
  {
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflowRecords.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "participant">().notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.workflowId, table.userId] })],
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    reviewerId: uuid("reviewer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    revieweeId: uuid("reviewee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    body: text("body").default("").notNull(),
    auditStatus: auditStatusEnum("audit_status").default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("reviews_entity_idx").on(table.entityType, table.entityId),
    index("reviews_reviewee_idx").on(table.revieweeId),
    uniqueIndex("reviews_entity_reviewer_idx").on(
      table.entityType,
      table.entityId,
      table.reviewerId,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    category: text("category").notNull(),
    eventKey: text("event_key").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    title: text("title").notNull(),
    body: text("body").default("").notNull(),
    presentation: text("presentation")
      .$type<"standard" | "important">()
      .default("standard")
      .notNull(),
    presentedAt: timestamp("presented_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("notification_recipient_event_idx").on(
      table.recipientId,
      table.eventKey,
    ),
    index("notifications_recipient_created_idx").on(
      table.recipientId,
      table.createdAt,
    ),
  ],
);

export const badgeDefinitions = pgTable("badge_definitions", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  kind: text("kind")
    .$type<"growth" | "certification" | "role" | "achievement" | "functional">()
    .default("achievement")
    .notNull(),
  source: text("source"),
  group: text("group").default("community").notNull(),
  showcasePolicy: text("showcase_policy")
    .$type<"public_optional" | "private_only" | "never">()
    .default("public_optional")
    .notNull(),
  actionKind: text("action_kind").default("none").notNull(),
  publicDescription: text("public_description").default("").notNull(),
  grantMode: text("grant_mode")
    .$type<"derived" | "manual" | "role" | "identity">()
    .default("derived")
    .notNull(),
  defaultValidityDays: integer("default_validity_days"),
  description: text("description").notNull(),
  criteriaText: text("criteria_text").default("").notNull(),
  unit: text("unit").default("次").notNull(),
  motif: text("motif").notNull(),
  stylePreset: text("style_preset"),
  tiers: jsonb("tiers")
    .$type<
      Array<{
        level: number;
        threshold: number;
        label: string;
        minRating?: number;
      }>
    >()
    .notNull(),
  version: integer("version").default(1).notNull(),
  active: boolean("active").default(true).notNull(),
});

export const userBadges = pgTable(
  "user_badges",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badgeId: text("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    level: integer("level").default(0).notNull(),
    progress: integer("progress").default(0).notNull(),
    visible: boolean("visible").default(true).notNull(),
    status: text("status")
      .$type<"active" | "expired" | "revoked">()
      .default("active")
      .notNull(),
    sourceType: text("source_type").default("legacy").notNull(),
    sourceId: text("source_id"),
    grantedBy: uuid("granted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    grantedByStaffId: uuid("granted_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    primary: boolean("primary").default(false).notNull(),
    awardedAt: timestamp("awarded_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: text("revoked_reason").default("").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.badgeId] })],
);

export const badgeAuditLogs = pgTable(
  "badge_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badgeId: text("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorStaffId: uuid("actor_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    action: text("action").notNull(),
    sourceType: text("source_type").default("system").notNull(),
    sourceId: text("source_id"),
    reason: text("reason").default("").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("badge_audit_user_created_idx").on(table.userId, table.createdAt),
    index("badge_audit_badge_created_idx").on(table.badgeId, table.createdAt),
  ],
);

export const badgeShowcaseSlots = pgTable(
  "badge_showcase_slots",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slot: integer("slot").notNull(),
    badgeId: text("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.slot] }),
    uniqueIndex("badge_showcase_user_badge_idx").on(
      table.userId,
      table.badgeId,
    ),
  ],
);

export const badgeLevelUnlocks = pgTable(
  "badge_level_unlocks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badgeId: text("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    level: integer("level").notNull(),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.badgeId, table.level] }),
  ],
);

export const badgeEvents = pgTable(
  "badge_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventKey: text("event_key").notNull().unique(),
    metricKey: text("metric_key").notNull(),
    delta: integer("delta").default(1).notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("badge_events_user_metric_idx").on(
      table.userId,
      table.metricKey,
      table.createdAt,
    ),
  ],
);

export const growthEvents = pgTable(
  "growth_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventKey: text("event_key").notNull().unique(),
    type: text("type").notNull(),
    points: integer("points").notNull(),
    description: text("description").default("").notNull(),
    sourceType: text("source_type"),
    sourceId: text("source_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: text("revoked_reason").default("").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
  },
  (table) => [
    index("growth_events_user_occurred_idx").on(table.userId, table.occurredAt),
    index("growth_events_source_idx").on(table.sourceType, table.sourceId),
  ],
);

export const growthContributionFacts = pgTable(
  "growth_contribution_facts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceType: text("source_type").$type<"post" | "comment">().notNull(),
    sourceId: uuid("source_id").notNull(),
    ruleKey: text("rule_key").notNull(),
    badgeId: text("badge_id")
      .notNull()
      .references(() => badgeDefinitions.id, { onDelete: "cascade" }),
    status: text("status")
      .$type<"active" | "revoked">()
      .default("active")
      .notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: text("revoked_reason").default("").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("growth_contribution_source_badge_idx").on(
      table.userId,
      table.badgeId,
      table.sourceType,
      table.sourceId,
    ),
    index("growth_contribution_user_rule_status_idx").on(
      table.userId,
      table.ruleKey,
      table.status,
    ),
  ],
);

export const userGrowthSummaries = pgTable("user_growth_summaries", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  score: integer("score").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const staffRoles = pgTable(
  "staff_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role")
      .$type<"admin" | "reviewer" | "verification_reviewer" | "operator">()
      .notNull(),
    grantedBy: uuid("granted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reason: text("reason").default("").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role] }),
    index("staff_roles_active_idx").on(
      table.userId,
      table.revokedAt,
      table.expiresAt,
    ),
  ],
);

export const platformAuditLogs = pgTable(
  "platform_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    actorStaffId: uuid("actor_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "restrict" },
    ),
    capability: text("capability").notNull(),
    action: text("action").notNull(),
    scopeType: text("scope_type")
      .$type<"global" | "circle" | "organization">()
      .default("global")
      .notNull(),
    scopeId: text("scope_id"),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    idempotencyKey: text("idempotency_key").unique(),
    reason: text("reason").default("").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("platform_audit_actor_created_idx").on(
      table.actorId,
      table.createdAt,
    ),
    index("platform_audit_scope_created_idx").on(
      table.scopeType,
      table.scopeId,
      table.createdAt,
    ),
    index("platform_audit_target_created_idx").on(
      table.targetType,
      table.targetId,
      table.createdAt,
    ),
  ],
);

export const platformPolicyVersions = pgTable(
  "platform_policy_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    policyKey: text("policy_key")
      .$type<"terms" | "privacy" | "community_guidelines">()
      .default("community_guidelines")
      .notNull(),
    version: integer("version").notNull(),
    status: text("status")
      .$type<"draft" | "published" | "replaced">()
      .default("draft")
      .notNull(),
    title: text("title").notNull(),
    summary: text("summary").default("").notNull(),
    content: text("content").notNull(),
    requiresAcknowledgement: boolean("requires_acknowledgement")
      .default(false)
      .notNull(),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "restrict",
    }),
    createdByStaffId: uuid("created_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "restrict" },
    ),
    publishedBy: uuid("published_by").references(() => users.id, {
      onDelete: "set null",
    }),
    publishedByStaffId: uuid("published_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("platform_policy_key_version_idx").on(
      table.policyKey,
      table.version,
    ),
    index("platform_policy_status_published_idx").on(
      table.policyKey,
      table.status,
      table.publishedAt,
    ),
  ],
);

export const platformPolicyAcknowledgements = pgTable(
  "platform_policy_acknowledgements",
  {
    policyVersionId: uuid("policy_version_id")
      .notNull()
      .references(() => platformPolicyVersions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.policyVersionId, table.userId] }),
    index("platform_policy_ack_user_idx").on(
      table.userId,
      table.acknowledgedAt,
    ),
  ],
);

export const platformAnnouncements = pgTable(
  "platform_announcements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    key: text("key").notNull().unique(),
    kind: text("kind")
      .$type<"normal" | "important" | "required" | "maintenance">()
      .default("normal")
      .notNull(),
    audience: text("audience")
      .$type<"everyone" | "authenticated" | "verified">()
      .default("everyone")
      .notNull(),
    priority: integer("priority").default(0).notNull(),
    placements: text("placement")
      .$type<
        Array<
          | "global_banner"
          | "top_banner"
          | "home_inline"
          | "page_guidance"
          | "modal"
          | "notification_center"
        >
      >()
      .array()
      .notNull()
      .default(sql`'{global_banner}'::text[]`),
    ctaLabel: text("cta_label"),
    ctaPath: text("cta_path"),
    dismissible: boolean("dismissible").default(true).notNull(),
    requireAck: boolean("require_ack").default(false).notNull(),
    status: text("status")
      .$type<
        | "draft"
        | "scheduled"
        | "published"
        | "paused"
        | "expired"
        | "withdrawn"
      >()
      .default("draft")
      .notNull(),
    currentVersion: integer("current_version").default(1).notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    createdByStaffId: uuid("created_by_staff_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "restrict" }),
    updatedByStaffId: uuid("updated_by_staff_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (table) => [
    index("platform_announcements_delivery_idx").on(
      table.status,
      table.kind,
      table.startsAt,
      table.endsAt,
    ),
    index("platform_announcements_priority_idx").on(
      table.priority,
      table.updatedAt,
    ),
    check(
      "platform_announcements_priority_check",
      sql`${table.priority} >= 0 and ${table.priority} <= 100`,
    ),
    check(
      "platform_announcements_version_check",
      sql`${table.currentVersion} >= 1`,
    ),
  ],
);

export const platformAnnouncementVersions = pgTable(
  "platform_announcement_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => platformAnnouncements.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    createdByStaffId: uuid("created_by_staff_id")
      .notNull()
      .references(() => staffAccounts.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("platform_announcement_version_idx").on(
      table.announcementId,
      table.version,
    ),
  ],
);

export const platformAnnouncementReceipts = pgTable(
  "platform_announcement_receipts",
  {
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => platformAnnouncements.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.announcementId, table.userId] }),
    index("platform_announcement_receipt_user_idx").on(
      table.userId,
      table.updatedAt,
    ),
  ],
);

// C6 Sprint A · product feedback (separate from reports/moderation cases)
export const userFeedback = pgTable(
  "user_feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category")
      .$type<"bug" | "ux" | "suggestion" | "content" | "other">()
      .notNull(),
    body: text("body").notNull(),
    path: text("path"),
    release: text("release"),
    context: jsonb("context")
      .$type<Record<string, string>>()
      .default({})
      .notNull(),
    mediaKey: text("media_key"),
    status: text("status")
      .$type<"open" | "in_progress" | "resolved">()
      .default("open")
      .notNull(),
    priority: text("priority")
      .$type<"low" | "normal" | "high">()
      .default("normal")
      .notNull(),
    assigneeStaffId: uuid("assignee_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    userReply: text("user_reply"),
    userRepliedAt: timestamp("user_replied_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("user_feedback_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
    index("user_feedback_user_created_idx").on(table.userId, table.createdAt),
    index("user_feedback_category_idx").on(table.category),
  ],
);

export const userFeedbackEvents = pgTable(
  "user_feedback_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    feedbackId: uuid("feedback_id")
      .notNull()
      .references(() => userFeedback.id, { onDelete: "cascade" }),
    actorStaffId: uuid("actor_staff_id").references(() => staffAccounts.id, {
      onDelete: "set null",
    }),
    type: text("type")
      .$type<"create" | "note" | "reply" | "status" | "priority" | "assign">()
      .notNull(),
    body: text("body"),
    fromValue: text("from_value"),
    toValue: text("to_value"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("user_feedback_events_feedback_idx").on(
      table.feedbackId,
      table.createdAt,
    ),
  ],
);

// C6 Sprint A · content operations (separate slots; never fakes "latest" order)
export const contentOperations = pgTable(
  "content_operations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    circleId: uuid("circle_id").references(() => circles.id, {
      onDelete: "cascade",
    }),
    slot: text("slot")
      .$type<"home_featured" | "circle_pinned" | "recommended">()
      .notNull(),
    reason: text("reason").default("").notNull(),
    // Per-post editorial weight 1..10 for the "recommended" slot; higher ranks
    // first in the recommended feed. Default 5 keeps existing rows unchanged.
    weight: integer("weight").default(5).notNull(),
    status: text("status")
      .$type<"active" | "withdrawn">()
      .default("active")
      .notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).defaultNow().notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdByStaffId: uuid("created_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    withdrawnByStaffId: uuid("withdrawn_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("content_ops_slot_post_uidx").on(
      table.slot,
      table.postId,
      table.circleId,
    ),
    index("content_ops_slot_status_idx").on(table.slot, table.status),
    index("content_ops_circle_idx").on(table.circleId),
    index("content_ops_post_idx").on(table.postId),
  ],
);

// C6 Sprint A · special account designations (identity only, NOT distribution)
export const accountDesignations = pgTable(
  "account_designations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type")
      .$type<"platform_official" | "verified_creator" | "campus_institution">()
      .notNull(),
    reason: text("reason").default("").notNull(),
    status: text("status")
      .$type<"active" | "withdrawn">()
      .default("active")
      .notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).defaultNow().notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    grantedByStaffId: uuid("granted_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    withdrawnByStaffId: uuid("withdrawn_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("account_designation_user_idx").on(table.userId, table.status),
    index("account_designation_type_idx").on(table.type, table.status),
  ],
);

// C6 Sprint A · distribution grants (traffic boost is separate from identity)
export const distributionGrants = pgTable(
  "distribution_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").default("").notNull(),
    // Bounded boost weight 0..100; identity never grants this automatically.
    boostCap: integer("boost_cap").default(0).notNull(),
    status: text("status")
      .$type<"active" | "withdrawn">()
      .default("active")
      .notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).defaultNow().notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    grantedByStaffId: uuid("granted_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    withdrawnByStaffId: uuid("withdrawn_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("distribution_grant_user_idx").on(table.userId, table.status),
  ],
);

export const verificationRequests = pgTable(
  "verification_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type")
      .$type<"student" | "alumni" | "staff" | "organization" | "institution" | "campus_service">()
      .default("student")
      .notNull(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    method: text("method")
      .$type<"campus_email" | "manual_document" | "school_sso" | "chsi_manual">()
      .default("manual_document")
      .notNull(),
    evidenceType: text("evidence_type")
      .$type<
        | "student_card"
        | "academic_portal"
        | "course_schedule"
        | "alumni_record"
        | "staff_record"
        | "organization_authorization"
        | "institution_authorization"
        | "campus_service_qualification"
        | "chsi_online_verification"
      >()
      .default("student_card")
      .notNull(),
    campusEmail: text("campus_email").notNull(),
    institution: text("institution")
      .default("广东外语外贸大学")
      .notNull(),
    college: text("college").notNull(),
    year: text("year").notNull(),
    stage: text("stage")
      .$type<"undergraduate" | "graduate" | "other">()
      .default("other")
      .notNull(),
    status: text("status")
      .$type<
        | "draft"
        | "pending"
        | "needs_changes"
        | "approved"
        | "rejected"
        | "revoked"
      >()
      .default("draft")
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    reviewNote: text("review_note").default("").notNull(),
    reviewerId: uuid("reviewer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewerStaffId: uuid("reviewer_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("verification_user_status_idx").on(table.userId, table.status),
    index("verification_status_created_idx").on(table.status, table.createdAt),
    check(
      "verification_requests_subject_check",
      sql`${table.organizationId} is null or ${table.type} = 'organization'`,
    ),
  ],
);

export const identityClaims = pgTable(
  "identity_claims",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    type: text("type")
      .$type<"student" | "alumni" | "staff" | "organization" | "institution" | "campus_service">()
      .notNull(),
    requestId: uuid("request_id")
      .notNull()
      .unique()
      .references(() => verificationRequests.id, { onDelete: "cascade" }),
    status: text("status")
      .$type<"active" | "expired" | "revoked">()
      .default("active")
      .notNull(),
    primary: boolean("primary").default(false).notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("identity_claims_user_status_idx").on(table.userId, table.status),
    index("identity_claims_organization_status_idx").on(
      table.organizationId,
      table.status,
    ),
    check(
      "identity_claims_subject_check",
      sql`(${table.userId} is not null and ${table.organizationId} is null) or (${table.userId} is null and ${table.organizationId} is not null and ${table.type} = 'organization')`,
    ),
  ],
);

export const verificationEvidence = pgTable(
  "verification_evidence",
  {
    requestId: uuid("request_id")
      .notNull()
      .references(() => verificationRequests.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.requestId, table.mediaId] }),
    uniqueIndex("verification_evidence_position_idx").on(
      table.requestId,
      table.position,
    ),
  ],
);

export const verifiedProfileClaims = pgTable(
  "verified_profile_claims",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    claimType: text("claim_type").$type<"college" | "year">().notNull(),
    value: text("value").notNull(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => verificationRequests.id, { onDelete: "cascade" }),
    verifiedAt: timestamp("verified_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.claimType] })],
);

export const verificationAuditLogs = pgTable(
  "verification_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => verificationRequests.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    actorStaffId: uuid("actor_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "cascade" },
    ),
    action: text("action").notNull(),
    note: text("note").default("").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("verification_audit_request_idx").on(
      table.requestId,
      table.createdAt,
    ),
  ],
);

export const feedSessions = pgTable(
  "feed_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    filterType: text("filter_type"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("feed_sessions_user_expires_idx").on(table.userId, table.expiresAt),
  ],
);

export const feedSessionItems = pgTable(
  "feed_session_items",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => feedSessions.id, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    score: integer("score").notNull(),
    scoreExplanation: jsonb("score_explanation")
      .$type<Record<string, number | string | boolean | null>>()
      .default({})
      .notNull(),
    strategy: text("strategy")
      .$type<
        | "exploitation"
        | "exploration_new_creator"
        | "exploration_fresh"
        | "exploration_underexposed"
      >()
      .default("exploitation")
      .notNull(),
    configurationVersion: integer("configuration_version").default(1).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sessionId, table.position] }),
    uniqueIndex("feed_session_post_idx").on(table.sessionId, table.postId),
  ],
);

export const feedEvents = pgTable(
  "feed_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => feedSessions.id, {
      onDelete: "set null",
    }),
    eventType: text("event_type")
      .$type<"impression" | "open" | "not_interested" | "hide">()
      .notNull(),
    eventKey: text("event_key").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("feed_events_user_post_created_idx").on(
      table.userId,
      table.postId,
      table.createdAt,
    ),
    index("feed_events_user_type_created_idx").on(
      table.userId,
      table.eventType,
      table.createdAt,
    ),
  ],
);

export const contentSafetyRules = pgTable(
  "content_safety_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    key: text("key").notNull().unique(),
    literal: text("literal").notNull(),
    matchMode: text("match_mode")
      .$type<"literal" | "regex">()
      .default("literal")
      .notNull(),
    severity: text("severity")
      .$type<"low" | "medium" | "high">()
      .default("medium")
      .notNull(),
    allowlist: jsonb("allowlist").$type<string[]>().default([]).notNull(),
    scopes: jsonb("scopes")
      .$type<Array<"post" | "comment" | "profile" | "circle" | "message">>()
      .default(["post", "comment"])
      .notNull(),
    category: text("category").notNull(),
    effect: text("effect")
      .$type<"SIGNAL" | "REVIEW" | "BLOCK">()
      .notNull(),
    reasonCode: text("reason_code").notNull(),
    notes: text("notes").default("").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    version: integer("version").default(1).notNull(),
    updatedByStaffId: uuid("updated_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    ...timestamps,
  },
  (table) => [
    index("content_safety_rules_enabled_effect_idx").on(
      table.enabled,
      table.effect,
      table.updatedAt,
    ),
    check("content_safety_rules_literal_length_check", sql`char_length(${table.literal}) between 2 and 80`),
  ],
);

export const contentRiskEvaluations = pgTable(
  "content_risk_evaluations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    targetType: text("target_type").$type<"post" | "comment">().notNull(),
    targetId: uuid("target_id").notNull(),
    contentRevision: text("content_revision").notNull(),
    riskLevel: text("risk_level").$type<"LOW" | "MEDIUM" | "HIGH">().notNull(),
    riskScore: integer("risk_score").notNull(),
    visibility: text("visibility")
      .$type<"public" | "limited" | "held" | "removed">()
      .notNull(),
    reasonCodes: jsonb("reason_codes").$type<string[]>().default([]).notNull(),
    ruleVersion: integer("rule_version").notNull(),
    evaluator: text("evaluator").default("rules-v1").notNull(),
    materialEdit: boolean("material_edit").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("content_risk_revision_idx").on(
      table.targetType,
      table.targetId,
      table.contentRevision,
    ),
    index("content_risk_queue_idx").on(
      table.riskLevel,
      table.visibility,
      table.createdAt,
    ),
  ],
);

export const searchOperationRules = pgTable(
  "search_operation_rules",
  {
    key: text("key").primaryKey(),
    kind: text("kind").$type<"synonym" | "action">().notNull(),
    canonicalTarget: text("canonical_target").notNull(),
    aliases: jsonb("aliases").$type<string[]>().default([]).notNull(),
    keywords: jsonb("keywords").$type<string[]>().default([]).notNull(),
    boost: integer("boost").default(0).notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    version: integer("version").default(1).notNull(),
    lastReason: text("last_reason").default("").notNull(),
    updatedByStaffId: uuid("updated_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    ...timestamps,
  },
  (table) => [
    index("search_operation_rules_kind_enabled_idx").on(
      table.kind,
      table.enabled,
      table.updatedAt,
    ),
    check("search_operation_rules_boost_check", sql`${table.boost} between -20 and 20`),
  ],
);

export const searchQueryAggregates = pgTable(
  "search_query_aggregates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bucketStart: timestamp("bucket_start", { withTimezone: true }).notNull(),
    queryFingerprint: text("query_fingerprint").notNull(),
    displayQuery: text("display_query").notNull(),
    queryCount: integer("query_count").default(1).notNull(),
    resultCount: integer("result_count").default(0).notNull(),
    noResultCount: integer("no_result_count").default(0).notNull(),
    actionHitCount: integer("action_hit_count").default(0).notNull(),
    topResultType: text("top_result_type"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("search_query_bucket_fingerprint_idx").on(
      table.bucketStart,
      table.queryFingerprint,
    ),
    index("search_query_aggregate_expiry_idx").on(table.expiresAt),
  ],
);

export const recommendationConfigurations = pgTable(
  "recommendation_configurations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    version: integer("version").notNull().unique(),
    algorithmVersion: text("algorithm_version").default("recommendation-v1").notNull(),
    status: text("status").$type<"active" | "archived">().default("active").notNull(),
    weights: jsonb("weights")
      .$type<Record<string, number>>()
      .default({})
      .notNull(),
    parameters: jsonb("parameters")
      .$type<Record<string, number>>()
      .default({})
      .notNull(),
    reason: text("reason").default("").notNull(),
    createdByStaffId: uuid("created_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("recommendation_active_configuration_idx")
      .on(table.status)
      .where(sql`${table.status} = 'active'`),
  ],
);

export const chsiVerificationCredentials = pgTable(
  "chsi_verification_credentials",
  {
    requestId: uuid("request_id")
      .primaryKey()
      .references(() => verificationRequests.id, { onDelete: "cascade" }),
    encryptedCredential: text("encrypted_credential"),
    iv: text("iv"),
    authTag: text("auth_tag"),
    keyVersion: integer("key_version").default(1).notNull(),
    fingerprint: text("fingerprint").notNull(),
    credentialStatus: text("credential_status")
      .$type<"pending" | "duplicate_review" | "revealed" | "cleared" | "expired">()
      .default("pending")
      .notNull(),
    invalidAttempts: integer("invalid_attempts").default(0).notNull(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    clearAfter: timestamp("clear_after", { withTimezone: true }),
    revealedAt: timestamp("revealed_at", { withTimezone: true }),
    revealedByStaffId: uuid("revealed_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    ...timestamps,
  },
  (table) => [
    index("chsi_credential_fingerprint_status_idx").on(
      table.fingerprint,
      table.credentialStatus,
    ),
    index("chsi_credential_cleanup_idx").on(
      table.credentialStatus,
      table.expiresAt,
      table.clearAfter,
    ),
  ],
);

export const activityMinuteBuckets = pgTable(
  "activity_minute_buckets",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    minute: timestamp("minute", { withTimezone: true }).notNull(),
    activeSeconds: integer("active_seconds").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.minute] })],
);

export const drafts = pgTable(
  "drafts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legacyId: text("legacy_id").unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actingAccountId: uuid("acting_account_id").references(
      () => communityAccounts.id,
      { onDelete: "set null" },
    ),
    type: postTypeEnum("type").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    ...timestamps,
  },
  (table) => [
    index("drafts_user_updated_idx").on(table.userId, table.updatedAt),
    index("drafts_account_updated_idx").on(table.actingAccountId, table.updatedAt),
  ],
);

export const migrationJobs = pgTable("migration_jobs", {
  id: uuid("id").defaultRandom().primaryKey(),
  source: text("source").notNull(),
  sourceFingerprint: text("source_fingerprint").notNull().unique(),
  requestedBy: uuid("requested_by").references(() => users.id, {
    onDelete: "set null",
  }),
  status: text("status")
    .$type<"pending" | "running" | "completed" | "partial" | "failed">()
    .default("pending")
    .notNull(),
  summary: jsonb("summary")
    .$type<Record<string, unknown>>()
    .default({})
    .notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const missionDefinitions = pgTable("mission_definitions", {
  code: text("code").primaryKey(),
  title: text("title").notNull(),
  description: text("description").default("").notNull(),
  cadence: text("cadence")
    .$type<"one_time" | "weekly">()
    .default("one_time")
    .notNull(),
  metricType: text("metric_type").notNull(),
  target: integer("target").default(1).notNull(),
  rewardKey: text("reward_key"),
  active: boolean("active").default(true).notNull(),
  ...timestamps,
});

export const userMissionProgress = pgTable(
  "user_mission_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    missionCode: text("mission_code")
      .notNull()
      .references(() => missionDefinitions.code, { onDelete: "cascade" }),
    periodKey: text("period_key").notNull(),
    progress: integer("progress").default(0).notNull(),
    target: integer("target").default(1).notNull(),
    status: text("status")
      .$type<"active" | "completed">()
      .default("active")
      .notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    lastEventKey: text("last_event_key"),
    ...timestamps,
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.missionCode, table.periodKey],
    }),
    index("mission_progress_user_status_idx").on(
      table.userId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const rewardGrants = pgTable(
  "reward_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rewardKey: text("reward_key").notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id").notNull(),
    eventKey: text("event_key").notNull().unique(),
    status: text("status")
      .$type<"active" | "revoked">()
      .default("active")
      .notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    index("reward_grants_user_status_idx").on(
      table.userId,
      table.status,
      table.grantedAt,
    ),
  ],
);

export const platformFeatureFlags = pgTable(
  "platform_feature_flags",
  {
    key: text("key").primaryKey(),
    enabled: boolean("enabled").default(false).notNull(),
    rolloutStatus: text("rollout_status")
      .$type<"OFF" | "BETA" | "PUBLIC">()
      .default("OFF")
      .notNull(),
    description: text("description").default("").notNull(),
    riskLevel: text("risk_level")
      .$type<"low" | "medium" | "high">()
      .default("low")
      .notNull(),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedByStaffId: uuid("updated_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    lastReason: text("last_reason").default("").notNull(),
    ...timestamps,
  },
  (table) => [
    index("platform_feature_flags_enabled_idx").on(
      table.enabled,
      table.updatedAt,
    ),
  ],
);

export const platformRuntimeSettings = pgTable("platform_runtime_settings", {
  id: text("id").primaryKey().default("global"),
  mode: text("mode")
    .$type<"normal" | "maintenance" | "read_only">()
    .default("normal")
    .notNull(),
  reason: text("reason").default("").notNull(),
  announcement: text("announcement").default("").notNull(),
  expectedRecoveryAt: timestamp("expected_recovery_at", {
    withTimezone: true,
  }),
  version: integer("version").default(1).notNull(),
  lastIdempotencyKey: text("last_idempotency_key"),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedByStaffId: uuid("updated_by_staff_id").references(
    () => staffAccounts.id,
    { onDelete: "set null" },
  ),
  ...timestamps,
});

export const platformCircuitBreakers = pgTable("platform_circuit_breakers", {
  key: text("key").primaryKey(),
  blocked: boolean("blocked").default(false).notNull(),
  reason: text("reason").default("").notNull(),
  version: integer("version").default(1).notNull(),
  lastIdempotencyKey: text("last_idempotency_key"),
  updatedByStaffId: uuid("updated_by_staff_id").references(
    () => staffAccounts.id,
    { onDelete: "set null" },
  ),
  ...timestamps,
});

export const commerceProducts = pgTable(
  "commerce_products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").default("").notNull(),
    kind: text("kind")
      .$type<"personal_subscription" | "organization_subscription" | "one_time">()
      .notNull(),
    entitlementKey: text("entitlement_key").notNull(),
    requiresVerifiedOrganization: boolean("requires_verified_organization")
      .default(false)
      .notNull(),
    active: boolean("active").default(false).notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    ...timestamps,
  },
  (table) => [
    index("commerce_products_active_kind_idx").on(table.active, table.kind),
  ],
);

export const commercePrices = pgTable(
  "commerce_prices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => commerceProducts.id, { onDelete: "cascade" }),
    billingPeriod: text("billing_period")
      .$type<"none" | "month" | "year">()
      .default("none")
      .notNull(),
    currency: text("currency").default("CNY").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    active: boolean("active").default(false).notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("commerce_price_product_period_currency_idx").on(
      table.productId,
      table.billingPeriod,
      table.currency,
    ),
  ],
);

export const commerceOrders = pgTable(
  "commerce_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "restrict",
    }),
    status: text("status")
      .$type<
        "draft" | "pending" | "paid" | "cancelled" | "refunded" | "expired"
      >()
      .default("pending")
      .notNull(),
    currency: text("currency").default("CNY").notNull(),
    totalAmountMinor: integer("total_amount_minor").default(0).notNull(),
    provider: text("provider").$type<"mock" | "future">().default("mock").notNull(),
    providerReference: text("provider_reference").unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("commerce_orders_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("commerce_orders_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
    index("commerce_orders_organization_idx").on(
      table.organizationId,
      table.createdAt,
    ),
  ],
);

export const commerceOrderItems = pgTable(
  "commerce_order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => commerceOrders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => commerceProducts.id, { onDelete: "restrict" }),
    priceId: uuid("price_id")
      .notNull()
      .references(() => commercePrices.id, { onDelete: "restrict" }),
    productCode: text("product_code").notNull(),
    productName: text("product_name").notNull(),
    quantity: integer("quantity").default(1).notNull(),
    unitAmountMinor: integer("unit_amount_minor").notNull(),
    entitlementKey: text("entitlement_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("commerce_order_items_order_idx").on(table.orderId)],
);

export const commercePayments = pgTable(
  "commerce_payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .unique()
      .references(() => commerceOrders.id, { onDelete: "restrict" }),
    provider: text("provider").$type<"mock" | "future">().default("mock").notNull(),
    providerPaymentId: text("provider_payment_id").notNull().unique(),
    status: text("status")
      .$type<"pending" | "succeeded" | "failed" | "refunded">()
      .default("pending")
      .notNull(),
    currency: text("currency").default("CNY").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    failureCode: text("failure_code").default("").notNull(),
    succeededAt: timestamp("succeeded_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("commerce_payments_order_status_idx").on(
      table.orderId,
      table.status,
    ),
  ],
);

export const commercePaymentEvents = pgTable(
  "commerce_payment_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => commercePayments.id, { onDelete: "restrict" }),
    provider: text("provider").default("mock").notNull(),
    providerEventId: text("provider_event_id").notNull(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("commerce_payment_provider_event_idx").on(
      table.provider,
      table.providerEventId,
    ),
  ],
);

export const commerceSubscriptions = pgTable(
  "commerce_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "restrict",
    }),
    productId: uuid("product_id")
      .notNull()
      .references(() => commerceProducts.id, { onDelete: "restrict" }),
    orderId: uuid("order_id")
      .notNull()
      .unique()
      .references(() => commerceOrders.id, { onDelete: "restrict" }),
    status: text("status")
      .$type<"trialing" | "active" | "paused" | "cancelled" | "expired">()
      .default("active")
      .notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    currentPeriodEnd: timestamp("current_period_end", {
      withTimezone: true,
    }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("commerce_subscriptions_user_status_idx").on(
      table.userId,
      table.status,
      table.currentPeriodEnd,
    ),
    index("commerce_subscriptions_organization_status_idx").on(
      table.organizationId,
      table.status,
      table.currentPeriodEnd,
    ),
  ],
);

export const commerceRefunds = pgTable(
  "commerce_refunds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => commerceOrders.id, { onDelete: "restrict" }),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => commercePayments.id, { onDelete: "restrict" }),
    requestedBy: uuid("requested_by").references(() => users.id, {
      onDelete: "restrict",
    }),
    requestedByStaffId: uuid("requested_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "restrict" },
    ),
    processedBy: uuid("processed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    processedByStaffId: uuid("processed_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    amountMinor: integer("amount_minor").notNull(),
    status: text("status")
      .$type<"requested" | "approved" | "rejected" | "succeeded" | "failed">()
      .default("requested")
      .notNull(),
    reason: text("reason").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("commerce_refunds_order_status_idx").on(table.orderId, table.status),
  ],
);

export const adCampaigns = pgTable(
  "ad_campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "restrict",
    }),
    createdByStaffId: uuid("created_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "restrict" },
    ),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    status: text("status")
      .$type<
        "draft" | "pending_review" | "approved" | "active" | "paused" | "ended" | "rejected"
      >()
      .default("draft")
      .notNull(),
    budgetMinor: integer("budget_minor").default(0).notNull(),
    spentMinor: integer("spent_minor").default(0).notNull(),
    currency: text("currency").default("CNY").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    targeting: jsonb("targeting")
      .$type<Record<string, string | number | boolean | string[] | null>>()
      .default({})
      .notNull(),
    reviewNote: text("review_note").default("").notNull(),
    ...timestamps,
  },
  (table) => [
    index("ad_campaigns_status_schedule_idx").on(
      table.status,
      table.startsAt,
      table.endsAt,
    ),
  ],
);

export const adCreatives = pgTable(
  "ad_creatives",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => adCampaigns.id, { onDelete: "cascade" }),
    postId: uuid("post_id").references(() => posts.id, {
      onDelete: "set null",
    }),
    mediaId: uuid("media_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    body: text("body").default("").notNull(),
    disclosureLabel: text("disclosure_label").default("推广").notNull(),
    status: text("status")
      .$type<"draft" | "pending_review" | "approved" | "rejected">()
      .default("draft")
      .notNull(),
    reviewNote: text("review_note").default("").notNull(),
    ...timestamps,
  },
  (table) => [
    index("ad_creatives_campaign_status_idx").on(
      table.campaignId,
      table.status,
    ),
  ],
);

export const adPlacements = pgTable(
  "ad_placements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => adCampaigns.id, { onDelete: "cascade" }),
    creativeId: uuid("creative_id")
      .notNull()
      .references(() => adCreatives.id, { onDelete: "cascade" }),
    placement: text("placement")
      .$type<"feed" | "search" | "circle" | "activity" | "market">()
      .notNull(),
    status: text("status")
      .$type<"draft" | "active" | "paused" | "ended">()
      .default("draft")
      .notNull(),
    maxFrequencyPerDay: integer("max_frequency_per_day").default(2).notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("ad_placements_status_schedule_idx").on(
      table.placement,
      table.status,
      table.startsAt,
      table.endsAt,
    ),
  ],
);

export const adEvents = pgTable(
  "ad_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    placementId: uuid("placement_id")
      .notNull()
      .references(() => adPlacements.id, { onDelete: "cascade" }),
    creativeId: uuid("creative_id")
      .notNull()
      .references(() => adCreatives.id, { onDelete: "cascade" }),
    viewerId: uuid("viewer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: text("event_type")
      .$type<"impression" | "click" | "hide" | "report">()
      .notNull(),
    eventKey: text("event_key").notNull().unique(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ad_events_placement_type_time_idx").on(
      table.placementId,
      table.eventType,
      table.occurredAt,
    ),
  ],
);

export const promotionOrders = pgTable(
  "promotion_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "restrict" }),
    campaignId: uuid("campaign_id").references(() => adCampaigns.id, {
      onDelete: "set null",
    }),
    status: text("status")
      .$type<
        | "draft"
        | "pending_review"
        | "approved"
        | "active"
        | "paused"
        | "completed"
        | "rejected"
        | "cancelled"
      >()
      .default("draft")
      .notNull(),
    budgetMinor: integer("budget_minor").default(0).notNull(),
    requestedImpressions: integer("requested_impressions").default(0).notNull(),
    reservedImpressions: integer("reserved_impressions").default(0).notNull(),
    deliveredImpressions: integer("delivered_impressions").default(0).notNull(),
    releasedImpressions: integer("released_impressions").default(0).notNull(),
    targeting: jsonb("targeting")
      .$type<{
        campus?: string;
        topics?: string[];
        interests?: string[];
      }>()
      .default({})
      .notNull(),
    reviewNote: text("review_note").default("").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    ...timestamps,
  },
  (table) => [
    index("promotion_orders_status_schedule_idx").on(
      table.status,
      table.startsAt,
      table.endsAt,
    ),
    index("promotion_orders_user_created_idx").on(
      table.createdBy,
      table.createdAt,
    ),
    check(
      "promotion_orders_counts_check",
      sql`${table.requestedImpressions} >= 0 and ${table.reservedImpressions} >= 0 and ${table.deliveredImpressions} >= 0 and ${table.releasedImpressions} >= 0 and ${table.reservedImpressions} <= ${table.requestedImpressions} and (${table.deliveredImpressions} + ${table.releasedImpressions}) <= ${table.reservedImpressions}`,
    ),
  ],
);

export const promotionEvents = pgTable(
  "promotion_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    promotionOrderId: uuid("promotion_order_id")
      .notNull()
      .references(() => promotionOrders.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    eventKey: text("event_key").notNull().unique(),
    viewerId: uuid("viewer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eligible: boolean("eligible").default(false).notNull(),
    visiblePermille: integer("visible_permille").default(0).notNull(),
    visibleMs: integer("visible_ms").default(0).notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("promotion_events_order_time_idx").on(
      table.promotionOrderId,
      table.createdAt,
    ),
    index("promotion_events_viewer_eligible_time_idx").on(
      table.viewerId,
      table.eligible,
      table.createdAt,
    ),
    check(
      "promotion_events_visibility_check",
      sql`${table.visiblePermille} >= 0 and ${table.visiblePermille} <= 1000 and ${table.visibleMs} >= 0`,
    ),
  ],
);

export const promotionCreditBuckets = pgTable(
  "promotion_credit_buckets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: text("source")
      .$type<"purchase" | "subscription" | "refund" | "admin">()
      .notNull(),
    sourceId: text("source_id").notNull(),
    granted: integer("granted").notNull(),
    available: integer("available").notNull(),
    reserved: integer("reserved").default(0).notNull(),
    consumed: integer("consumed").default(0).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("promotion_credit_source_idx").on(
      table.userId,
      table.source,
      table.sourceId,
    ),
    index("promotion_credit_user_expiry_idx").on(
      table.userId,
      table.expiresAt,
    ),
    check(
      "promotion_credit_buckets_balance_check",
      sql`${table.granted} >= 0 and ${table.available} >= 0 and ${table.reserved} >= 0 and ${table.consumed} >= 0 and (${table.available} + ${table.reserved} + ${table.consumed}) <= ${table.granted}`,
    ),
  ],
);

export const promotionCreditEntries = pgTable(
  "promotion_credit_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bucketId: uuid("bucket_id")
      .notNull()
      .references(() => promotionCreditBuckets.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    promotionOrderId: uuid("promotion_order_id").references(
      () => promotionOrders.id,
      { onDelete: "set null" },
    ),
    eventType: text("event_type")
      .$type<"grant" | "reserve" | "consume" | "release" | "refund" | "expire" | "adjustment">()
      .notNull(),
    availableDelta: integer("available_delta").default(0).notNull(),
    reservedDelta: integer("reserved_delta").default(0).notNull(),
    consumedDelta: integer("consumed_delta").default(0).notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    metadata: jsonb("metadata")
      .$type<Record<string, string | number | boolean | null>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("promotion_credit_entry_user_time_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("promotion_credit_entry_order_idx").on(
      table.promotionOrderId,
      table.createdAt,
    ),
  ],
);

// RC 2.2: push token registry. A user may register multiple devices (tokens);
// the token itself is globally unique so re-registering the same Expo push
// token upserts the row instead of duplicating it.
export const pushTokens = pgTable(
  "push_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    platform: text("platform")
      .$type<"ios" | "android" | "web" | string>()
      .notNull(),
    deviceId: text("device_id"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("push_tokens_token_idx").on(table.token),
    index("push_tokens_user_idx").on(table.userId),
  ],
);

// C4: 线下活动运营。状态机与报名状态见 lib/server/activities.ts；「报名中/已截止」
// 这类时间相位不落 status，避免依赖定时任务改状态。
export const activities = pgTable(
  "activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizerUserId: uuid("organizer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    circleId: uuid("circle_id").references(() => circles.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    body: text("body").default("").notNull(),
    coverMediaId: uuid("cover_media_id").references(() => mediaAssets.id, {
      onDelete: "set null",
    }),
    category: text("category")
      .$type<
        "sports" | "music" | "study" | "volunteer" | "career" | "social" | "other"
      >()
      .default("other")
      .notNull(),
    mode: text("mode")
      .$type<"offline" | "online" | "hybrid">()
      .default("offline")
      .notNull(),
    locationName: text("location_name").notNull(),
    locationDetail: text("location_detail"),
    campusPlaceId: uuid("campus_place_id").references(() => campusPlaces.id, {
      onDelete: "set null",
    }),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    signupOpenAt: timestamp("signup_open_at", { withTimezone: true }).notNull(),
    signupCloseAt: timestamp("signup_close_at", { withTimezone: true }).notNull(),
    capacity: integer("capacity"),
    waitlistEnabled: boolean("waitlist_enabled").default(true).notNull(),
    requireVerified: boolean("require_verified").default(true).notNull(),
    visibility: text("visibility")
      .$type<"public" | "campus_only" | "circle_only">()
      .default("public")
      .notNull(),
    status: text("status")
      .$type<
        | "draft"
        | "pending_review"
        | "published"
        | "rejected"
        | "cancelled"
        | "completed"
        | "archived"
      >()
      .default("draft")
      .notNull(),
    auditStatus: auditStatusEnum("audit_status").default("pending").notNull(),
    riskLevel: text("risk_level")
      .$type<"LOW" | "MEDIUM" | "HIGH">()
      .default("LOW")
      .notNull(),
    riskScore: integer("risk_score").default(0).notNull(),
    riskReasonCodes: jsonb("risk_reason_codes")
      .$type<string[]>()
      .default([])
      .notNull(),
    riskRuleVersion: integer("risk_rule_version").default(1).notNull(),
    riskEvaluatedAt: timestamp("risk_evaluated_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    reviewedByStaffId: uuid("reviewed_by_staff_id").references(
      () => staffAccounts.id,
      { onDelete: "set null" },
    ),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    version: integer("version").default(1).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index("activities_status_start_idx").on(table.status, table.startAt),
    index("activities_organizer_created_idx").on(
      table.organizerUserId,
      table.createdAt,
    ),
    index("activities_circle_start_idx").on(table.circleId, table.startAt),
    index("activities_audit_status_idx").on(table.auditStatus),
    check(
      "activities_time_order_check",
      sql`${table.endAt} > ${table.startAt} and ${table.signupCloseAt} > ${table.signupOpenAt} and ${table.signupCloseAt} <= ${table.startAt}`,
    ),
    check(
      "activities_capacity_check",
      sql`${table.capacity} is null or ${table.capacity} > 0`,
    ),
  ],
);

export const activitySignups = pgTable(
  "activity_signups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status")
      .$type<"confirmed" | "waitlisted" | "cancelled" | "checked_in" | "no_show">()
      .default("confirmed")
      .notNull(),
    note: text("note"),
    waitlistPosition: integer("waitlist_position"),
    idempotencyKey: text("idempotency_key"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    checkedInByUserId: uuid("checked_in_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    version: integer("version").default(1).notNull(),
    ...timestamps,
  },
  (table) => [
    index("activity_signups_activity_status_idx").on(
      table.activityId,
      table.status,
    ),
    index("activity_signups_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
    uniqueIndex("activity_signups_active_user_idx")
      .on(table.activityId, table.userId)
      .where(sql`${table.status} <> 'cancelled'`),
    uniqueIndex("activity_signups_idempotency_idx")
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
  ],
);

export const activityUpdates = pgTable(
  "activity_updates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    kind: text("kind")
      .$type<"change" | "reminder" | "cancel" | "recap">()
      .default("change")
      .notNull(),
    body: text("body").notNull(),
    ...timestamps,
  },
  (table) => [
    index("activity_updates_activity_created_idx").on(
      table.activityId,
      table.createdAt,
    ),
  ],
);

export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    type: text("type")
      .$type<
        | "created"
        | "submitted"
        | "approved"
        | "rejected"
        | "signup"
        | "waitlisted"
        | "promoted"
        | "cancelled"
        | "checked_in"
        | "no_show"
        | "completed"
        | "updated"
      >()
      .notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    ...timestamps,
  },
  (table) => [
    index("activity_events_activity_created_idx").on(
      table.activityId,
      table.createdAt,
    ),
  ],
);

export type DatabaseUser = typeof users.$inferSelect;
export type DatabaseProfile = typeof profiles.$inferSelect;
export type DatabasePost = typeof posts.$inferSelect;
