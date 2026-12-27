CREATE TABLE "badge_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"badge_id" text NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"source_type" text DEFAULT 'system' NOT NULL,
	"source_id" text,
	"reason" text DEFAULT '' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capability_entitlement_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entitlement_id" uuid NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"before" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"after" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "growth_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_key" text NOT NULL,
	"type" text NOT NULL,
	"points" integer NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"source_type" text,
	"source_id" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text DEFAULT '' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "growth_events_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE TABLE "identity_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"organization_id" uuid,
	"type" text NOT NULL,
	"request_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"primary" boolean DEFAULT false NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "identity_claims_request_id_unique" UNIQUE("request_id")
);
--> statement-breakpoint
CREATE TABLE "organization_members" (
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'editor' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_members_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"initials" text NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"avatar_media_id" uuid,
	"cover_media_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"official" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "user_growth_summaries" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "verification_requests" ALTER COLUMN "type" SET DEFAULT 'student';--> statement-breakpoint
ALTER TABLE "verification_requests" ALTER COLUMN "stage" SET DEFAULT 'other';--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "group" text DEFAULT 'community' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "showcase_policy" text DEFAULT 'public_optional' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "action_kind" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "public_description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "grant_mode" text DEFAULT 'derived' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "default_validity_days" integer;--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD COLUMN "source_id" text;--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD COLUMN "granted_by" uuid;--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD COLUMN "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD COLUMN "revoked_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "user_badges" ADD COLUMN "source_type" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_badges" ADD COLUMN "source_id" text;--> statement-breakpoint
ALTER TABLE "user_badges" ADD COLUMN "granted_by" uuid;--> statement-breakpoint
ALTER TABLE "user_badges" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_badges" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_badges" ADD COLUMN "revoked_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "badge_audit_logs" ADD CONSTRAINT "badge_audit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_audit_logs" ADD CONSTRAINT "badge_audit_logs_badge_id_badge_definitions_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badge_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_audit_logs" ADD CONSTRAINT "badge_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capability_entitlement_audit_logs" ADD CONSTRAINT "capability_entitlement_audit_logs_entitlement_id_capability_entitlements_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."capability_entitlements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capability_entitlement_audit_logs" ADD CONSTRAINT "capability_entitlement_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "growth_events" ADD CONSTRAINT "growth_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_claims" ADD CONSTRAINT "identity_claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_claims" ADD CONSTRAINT "identity_claims_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_claims" ADD CONSTRAINT "identity_claims_request_id_verification_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."verification_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_growth_summaries" ADD CONSTRAINT "user_growth_summaries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "badge_audit_user_created_idx" ON "badge_audit_logs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "badge_audit_badge_created_idx" ON "badge_audit_logs" USING btree ("badge_id","created_at");--> statement-breakpoint
CREATE INDEX "capability_entitlement_audit_idx" ON "capability_entitlement_audit_logs" USING btree ("entitlement_id","created_at");--> statement-breakpoint
CREATE INDEX "growth_events_user_occurred_idx" ON "growth_events" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "growth_events_source_idx" ON "growth_events" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "identity_claims_user_status_idx" ON "identity_claims" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "identity_claims_organization_status_idx" ON "identity_claims" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "organization_members_user_idx" ON "organization_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "organizations_status_updated_idx" ON "organizations" USING btree ("status","updated_at");--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD CONSTRAINT "capability_entitlements_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
UPDATE "verification_requests"
SET "type" = 'student'
WHERE "type" = 'campus_identity';
--> statement-breakpoint
INSERT INTO "verification_requests" (
	"user_id", "type", "method", "evidence_type", "campus_email", "college", "year", "stage",
	"status", "review_note", "submitted_at", "decided_at", "verified_at", "created_at", "updated_at"
)
SELECT
	u."id", 'student', 'manual_document', 'student_card', u."email", p."college", p."year", 'other',
	'approved', '由旧版已认证状态迁移', now(), now(), now(), now(), now()
FROM "users" AS u
JOIN "profiles" AS p ON p."user_id" = u."id"
WHERE u."campus_access_status" = 'approved'
	AND NOT EXISTS (
		SELECT 1 FROM "verification_requests" AS vr
		WHERE vr."user_id" = u."id" AND vr."status" = 'approved'
	);
--> statement-breakpoint
WITH ranked_requests AS (
	SELECT
		vr.*,
		row_number() OVER (
			PARTITION BY vr."user_id", vr."type"
			ORDER BY COALESCE(vr."verified_at", vr."decided_at", vr."updated_at") DESC, vr."id" DESC
		) AS identity_rank
	FROM "verification_requests" AS vr
	WHERE vr."status" = 'approved' AND vr."type" IN ('student', 'alumni', 'staff')
)
INSERT INTO "identity_claims" (
	"user_id", "organization_id", "type", "request_id", "status", "primary",
	"granted_at", "expires_at", "revoked_at", "created_at", "updated_at"
)
SELECT
	rr."user_id", NULL, rr."type", rr."id",
	CASE WHEN rr.identity_rank = 1 THEN 'active' ELSE 'revoked' END,
	CASE WHEN rr.identity_rank = 1 THEN true ELSE false END,
	COALESCE(rr."verified_at", rr."decided_at", rr."updated_at"), rr."expires_at",
	CASE WHEN rr.identity_rank = 1 THEN NULL ELSE COALESCE(rr."revoked_at", rr."updated_at") END,
	rr."created_at", rr."updated_at"
FROM ranked_requests AS rr
ON CONFLICT ("request_id") DO NOTHING;
--> statement-breakpoint
INSERT INTO "badge_audit_logs" (
	"user_id", "badge_id", "action", "source_type", "source_id", "reason", "created_at"
)
SELECT ub."user_id", ub."badge_id", 'migrated', 'legacy', NULL, '旧版徽章记录迁移', COALESCE(ub."awarded_at", ub."updated_at")
FROM "user_badges" AS ub
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "capability_entitlement_audit_logs" (
	"entitlement_id", "action", "reason", "before", "after", "created_at"
)
SELECT ce."id", 'migrated', '旧版权益记录迁移', '{}'::jsonb, to_jsonb(ce), ce."created_at"
FROM "capability_entitlements" AS ce;
--> statement-breakpoint
INSERT INTO "growth_events" (
	"user_id", "event_key", "type", "points", "description", "source_type", "source_id", "occurred_at"
)
SELECT p."user_id", 'growth:profile-complete:' || p."user_id"::text, 'profile_complete', 5,
	'完善个人资料', 'profile', p."user_id"::text, p."updated_at"
FROM "profiles" AS p
WHERE p."nickname" <> '' AND p."bio" <> '' AND p."college" <> '' AND p."year" <> ''
ON CONFLICT ("event_key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "growth_events" (
	"user_id", "event_key", "type", "points", "description", "source_type", "source_id", "occurred_at"
)
SELECT ic."user_id", 'growth:identity:' || ic."id"::text, 'identity_verified', 20,
	'完成有效身份认证', 'identity_claim', ic."id"::text, ic."granted_at"
FROM "identity_claims" AS ic
WHERE ic."status" = 'active' AND ic."user_id" IS NOT NULL AND ic."primary" = true
ON CONFLICT ("event_key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "growth_events" (
	"user_id", "event_key", "type", "points", "description", "source_type", "source_id", "occurred_at"
)
SELECT DISTINCT ON (p."author_id")
	p."author_id", 'growth:first-post:' || p."author_id"::text, 'first_approved_post', 5,
	'发布首条审核通过的内容', 'post', p."id"::text, p."created_at"
FROM "posts" AS p
WHERE p."audit_status" = 'approved' AND p."deleted_at" IS NULL
ORDER BY p."author_id", p."created_at", p."id"
ON CONFLICT ("event_key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "growth_events" (
	"user_id", "event_key", "type", "points", "description", "source_type", "source_id", "occurred_at"
)
SELECT cce."user_id", 'growth:circle-contribution:' || cce."id"::text, 'circle_contribution', cce."points",
	'完成一次有效圈子贡献', 'circle_contribution', cce."id"::text, cce."occurred_at"
FROM "circle_contribution_events" AS cce
WHERE cce."revoked_at" IS NULL
ON CONFLICT ("event_key") DO NOTHING;
--> statement-breakpoint
WITH workflow_participants AS (
	SELECT wr."id", wr."owner_id" AS user_id, COALESCE(wr."completed_at", wr."updated_at") AS completed_at
	FROM "workflow_records" AS wr
	WHERE wr."status" = 'completed' AND wr."participant_id" IS NOT NULL AND wr."participant_id" <> wr."owner_id"
	UNION ALL
	SELECT wr."id", wr."participant_id" AS user_id, COALESCE(wr."completed_at", wr."updated_at") AS completed_at
	FROM "workflow_records" AS wr
	WHERE wr."status" = 'completed' AND wr."participant_id" IS NOT NULL AND wr."participant_id" <> wr."owner_id"
), ranked_workflows AS (
	SELECT *, row_number() OVER (PARTITION BY user_id, (completed_at AT TIME ZONE 'UTC')::date ORDER BY completed_at, id) AS daily_rank
	FROM workflow_participants
)
INSERT INTO "growth_events" (
	"user_id", "event_key", "type", "points", "description", "source_type", "source_id", "occurred_at"
)
SELECT rw.user_id, 'growth:workflow:' || rw.id::text || ':' || rw.user_id::text, 'workflow_completed', 10,
	'完成一次双方确认的校园协作', 'workflow', rw.id::text, rw.completed_at
FROM ranked_workflows AS rw
WHERE rw.daily_rank <= 2
ON CONFLICT ("event_key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "user_growth_summaries" ("user_id", "score", "updated_at")
SELECT ge."user_id", GREATEST(0, SUM(ge."points"))::integer, now()
FROM "growth_events" AS ge
WHERE ge."revoked_at" IS NULL
GROUP BY ge."user_id"
ON CONFLICT ("user_id") DO UPDATE SET "score" = excluded."score", "updated_at" = excluded."updated_at";
--> statement-breakpoint
DROP INDEX IF EXISTS "verification_one_open_idx";
--> statement-breakpoint
CREATE UNIQUE INDEX "verification_personal_open_idx"
ON "verification_requests" ("user_id", "type")
WHERE "organization_id" IS NULL AND "status" IN ('draft', 'pending', 'needs_changes');
--> statement-breakpoint
CREATE UNIQUE INDEX "verification_organization_open_idx"
ON "verification_requests" ("organization_id")
WHERE "organization_id" IS NOT NULL AND "status" IN ('draft', 'pending', 'needs_changes');
--> statement-breakpoint
CREATE INDEX "posts_organization_created_idx" ON "posts" ("organization_id", "created_at");
--> statement-breakpoint
ALTER TABLE "identity_claims" ADD CONSTRAINT "identity_claims_subject_check" CHECK (
	("type" = 'organization' AND "organization_id" IS NOT NULL AND "user_id" IS NULL)
	OR ("type" <> 'organization' AND "user_id" IS NOT NULL AND "organization_id" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_subject_check" CHECK (
	("type" = 'organization' AND "organization_id" IS NOT NULL)
	OR ("type" <> 'organization' AND "organization_id" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_role_check" CHECK ("role" IN ('owner', 'admin', 'editor'));
--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_status_check" CHECK ("status" IN ('pending', 'active', 'suspended', 'revoked'));
--> statement-breakpoint
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_lifecycle_status_check" CHECK ("status" IN ('active', 'expired', 'revoked'));
--> statement-breakpoint
ALTER TABLE "growth_events" ADD CONSTRAINT "growth_events_points_positive_check" CHECK ("points" > 0);
--> statement-breakpoint
ALTER TABLE "user_growth_summaries" ADD CONSTRAINT "user_growth_score_nonnegative_check" CHECK ("score" >= 0);
