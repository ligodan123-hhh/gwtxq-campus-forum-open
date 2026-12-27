CREATE TABLE "staff_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legacy_user_id" uuid,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'pending_activation' NOT NULL,
	"requires_password_reset" boolean DEFAULT true NOT NULL,
	"failed_login_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"last_password_change_at" timestamp with time zone,
	"created_by_staff_id" uuid,
	"disabled_at" timestamp with time zone,
	"disabled_reason" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_accounts_legacy_user_id_unique" UNIQUE("legacy_user_id"),
	CONSTRAINT "staff_accounts_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "staff_captcha_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purpose" text DEFAULT 'login' NOT NULL,
	"answer_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"failed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_privacy_access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_account_id" uuid NOT NULL,
	"target_user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"reauthenticated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_privacy_access_grants_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "staff_privacy_access_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grant_id" uuid NOT NULL,
	"staff_account_id" uuid NOT NULL,
	"target_user_id" uuid NOT NULL,
	"conversation_id" uuid,
	"action" text NOT NULL,
	"cursor" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_account_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"idle_expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reauthenticated_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "ad_campaigns" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "commerce_refunds" ALTER COLUMN "requested_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "moderation_actions" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "moderation_audit_logs" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_policy_versions" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_audit_logs" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD COLUMN "created_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_audit_logs" ADD COLUMN "actor_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "capability_entitlement_audit_logs" ADD COLUMN "actor_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD COLUMN "granted_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "capability_policies" ADD COLUMN "updated_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "commerce_refunds" ADD COLUMN "requested_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "commerce_refunds" ADD COLUMN "processed_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD COLUMN "created_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD COLUMN "revoked_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "moderation_appeals" ADD COLUMN "reviewer_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "moderation_audit_logs" ADD COLUMN "actor_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "moderation_cases" ADD COLUMN "assigned_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ADD COLUMN "actor_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "platform_feature_flags" ADD COLUMN "updated_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "platform_policy_versions" ADD COLUMN "created_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "platform_policy_versions" ADD COLUMN "published_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "platform_runtime_settings" ADD COLUMN "updated_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "handled_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "user_badges" ADD COLUMN "granted_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "verification_audit_logs" ADD COLUMN "actor_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD COLUMN "reviewer_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "staff_accounts" ADD CONSTRAINT "staff_accounts_legacy_user_id_users_id_fk" FOREIGN KEY ("legacy_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_privacy_access_grants" ADD CONSTRAINT "staff_privacy_access_grants_staff_account_id_staff_accounts_id_fk" FOREIGN KEY ("staff_account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_privacy_access_grants" ADD CONSTRAINT "staff_privacy_access_grants_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_privacy_access_logs" ADD CONSTRAINT "staff_privacy_access_logs_grant_id_staff_privacy_access_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."staff_privacy_access_grants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_privacy_access_logs" ADD CONSTRAINT "staff_privacy_access_logs_staff_account_id_staff_accounts_id_fk" FOREIGN KEY ("staff_account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_privacy_access_logs" ADD CONSTRAINT "staff_privacy_access_logs_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_privacy_access_logs" ADD CONSTRAINT "staff_privacy_access_logs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_sessions" ADD CONSTRAINT "staff_sessions_staff_account_id_staff_accounts_id_fk" FOREIGN KEY ("staff_account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_accounts_role_status_idx" ON "staff_accounts" USING btree ("role","status");--> statement-breakpoint
CREATE INDEX "staff_accounts_locked_idx" ON "staff_accounts" USING btree ("locked_until");--> statement-breakpoint
CREATE INDEX "staff_captcha_expiry_idx" ON "staff_captcha_challenges" USING btree ("expires_at","used_at");--> statement-breakpoint
CREATE INDEX "staff_privacy_grant_staff_target_idx" ON "staff_privacy_access_grants" USING btree ("staff_account_id","target_user_id","expires_at");--> statement-breakpoint
CREATE INDEX "staff_privacy_log_staff_created_idx" ON "staff_privacy_access_logs" USING btree ("staff_account_id","created_at");--> statement-breakpoint
CREATE INDEX "staff_privacy_log_target_created_idx" ON "staff_privacy_access_logs" USING btree ("target_user_id","created_at");--> statement-breakpoint
CREATE INDEX "staff_sessions_account_idx" ON "staff_sessions" USING btree ("staff_account_id");--> statement-breakpoint
CREATE INDEX "staff_sessions_expiry_idx" ON "staff_sessions" USING btree ("expires_at","idle_expires_at","revoked_at");--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_created_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_audit_logs" ADD CONSTRAINT "badge_audit_logs_actor_staff_id_staff_accounts_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capability_entitlement_audit_logs" ADD CONSTRAINT "capability_entitlement_audit_logs_actor_staff_id_staff_accounts_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD CONSTRAINT "capability_entitlements_granted_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("granted_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capability_policies" ADD CONSTRAINT "capability_policies_updated_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("updated_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commerce_refunds" ADD CONSTRAINT "commerce_refunds_requested_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("requested_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commerce_refunds" ADD CONSTRAINT "commerce_refunds_processed_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("processed_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_created_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_revoked_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("revoked_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_appeals" ADD CONSTRAINT "moderation_appeals_reviewer_staff_id_staff_accounts_id_fk" FOREIGN KEY ("reviewer_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_audit_logs" ADD CONSTRAINT "moderation_audit_logs_actor_staff_id_staff_accounts_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_cases" ADD CONSTRAINT "moderation_cases_assigned_staff_id_staff_accounts_id_fk" FOREIGN KEY ("assigned_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_actor_staff_id_staff_accounts_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_feature_flags" ADD CONSTRAINT "platform_feature_flags_updated_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("updated_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_policy_versions" ADD CONSTRAINT "platform_policy_versions_created_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_policy_versions" ADD CONSTRAINT "platform_policy_versions_published_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("published_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_runtime_settings" ADD CONSTRAINT "platform_runtime_settings_updated_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("updated_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_handled_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("handled_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_granted_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("granted_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_audit_logs" ADD CONSTRAINT "verification_audit_logs_actor_staff_id_staff_accounts_id_fk" FOREIGN KEY ("actor_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_reviewer_staff_id_staff_accounts_id_fk" FOREIGN KEY ("reviewer_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_idempotency_key_unique" UNIQUE("idempotency_key");
--> statement-breakpoint
WITH ranked_staff AS (
	SELECT DISTINCT ON (sr."user_id")
		sr."user_id",
		sr."role"
	FROM "staff_roles" sr
	WHERE sr."revoked_at" IS NULL
		AND (sr."expires_at" IS NULL OR sr."expires_at" > now())
	ORDER BY sr."user_id", CASE WHEN sr."role" = 'admin' THEN 0 ELSE 1 END
)
INSERT INTO "staff_accounts" (
	"id",
	"legacy_user_id",
	"email",
	"display_name",
	"password_hash",
	"role",
	"status",
	"requires_password_reset"
)
SELECT
	CASE
		WHEN u."id" = '10000000-0000-4000-8000-000000000005'::uuid
			THEN '90000000-0000-4000-8000-000000000001'::uuid
		WHEN u."id" = '10000000-0000-4000-8000-000000000006'::uuid
			THEN '90000000-0000-4000-8000-000000000002'::uuid
		ELSE gen_random_uuid()
	END,
	u."id",
	u."email",
	COALESCE(NULLIF(p."nickname", ''), NULLIF(u."handle", ''), u."email"),
	u."password_hash",
	CASE WHEN rs."role" = 'admin' THEN 'owner' ELSE 'reviewer' END,
	CASE WHEN rs."role" = 'admin' THEN 'active' ELSE 'pending_activation' END,
	true
FROM ranked_staff rs
JOIN "users" u ON u."id" = rs."user_id"
LEFT JOIN "profiles" p ON p."user_id" = u."id"
ON CONFLICT ("legacy_user_id") DO UPDATE SET
	"role" = EXCLUDED."role",
	"status" = EXCLUDED."status",
	"requires_password_reset" = true,
	"updated_at" = now();
--> statement-breakpoint
UPDATE "moderation_cases" target
SET "assigned_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."assigned_staff_id" IS NULL
	AND target."assigned_to" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "reports" target
SET "handled_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."handled_by_staff_id" IS NULL
	AND target."handled_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "moderation_actions" target
SET "created_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."created_by_staff_id" IS NULL
	AND target."created_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "moderation_actions" target
SET "revoked_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."revoked_by_staff_id" IS NULL
	AND target."revoked_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "moderation_appeals" target
SET "reviewer_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."reviewer_staff_id" IS NULL
	AND target."reviewer_id" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "moderation_audit_logs" target
SET "actor_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."actor_staff_id" IS NULL
	AND target."actor_id" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "verification_requests" target
SET "reviewer_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."reviewer_staff_id" IS NULL
	AND target."reviewer_id" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "verification_audit_logs" target
SET "actor_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."actor_staff_id" IS NULL
	AND target."actor_id" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "platform_policy_versions" target
SET "created_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."created_by_staff_id" IS NULL
	AND target."created_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "platform_policy_versions" target
SET "published_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."published_by_staff_id" IS NULL
	AND target."published_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "platform_audit_logs" target
SET "actor_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."actor_staff_id" IS NULL
	AND target."actor_id" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "capability_policies" target
SET "updated_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."updated_by_staff_id" IS NULL
	AND target."updated_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "capability_entitlements" target
SET "granted_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."granted_by_staff_id" IS NULL
	AND target."granted_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "capability_entitlement_audit_logs" target
SET "actor_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."actor_staff_id" IS NULL
	AND target."actor_id" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "user_badges" target
SET "granted_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."granted_by_staff_id" IS NULL
	AND target."granted_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "badge_audit_logs" target
SET "actor_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."actor_staff_id" IS NULL
	AND target."actor_id" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "platform_feature_flags" target
SET "updated_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."updated_by_staff_id" IS NULL
	AND target."updated_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "platform_runtime_settings" target
SET "updated_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."updated_by_staff_id" IS NULL
	AND target."updated_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "commerce_refunds" target
SET "requested_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."requested_by_staff_id" IS NULL
	AND target."requested_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "commerce_refunds" target
SET "processed_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."processed_by_staff_id" IS NULL
	AND target."processed_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "ad_campaigns" target
SET "created_by_staff_id" = staff."id"
FROM "staff_accounts" staff
WHERE target."created_by_staff_id" IS NULL
	AND target."created_by" = staff."legacy_user_id";
--> statement-breakpoint
UPDATE "user_badges"
SET
	"status" = 'revoked',
	"visible" = false,
	"revoked_at" = COALESCE("revoked_at", now()),
	"revoked_reason" = '平台工作人员账号已与社区身份分离',
	"updated_at" = now()
WHERE "badge_id" IN ('staff-admin', 'content-reviewer')
	AND "source_type" = 'role'
	AND "status" = 'active';
--> statement-breakpoint
DELETE FROM "sessions" WHERE "audience" = 'staff';
