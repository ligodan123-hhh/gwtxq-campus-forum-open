ALTER TYPE "public"."report_target_type" ADD VALUE 'circle';--> statement-breakpoint
CREATE TABLE "moderation_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid,
	"supersedes_action_id" uuid,
	"target_type" "report_target_type" NOT NULL,
	"target_id" text NOT NULL,
	"subject_user_id" uuid,
	"action_type" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"reason_code" text NOT NULL,
	"user_message" text NOT NULL,
	"internal_note" text DEFAULT '' NOT NULL,
	"previous_state" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"revoked_by" uuid,
	"revoked_at" timestamp with time zone,
	"revoke_reason" text DEFAULT '' NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_actions_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "moderation_appeals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action_id" uuid NOT NULL,
	"appellant_id" uuid NOT NULL,
	"statement" text NOT NULL,
	"status" text DEFAULT 'submitted' NOT NULL,
	"reviewer_id" uuid,
	"decision_note" text DEFAULT '' NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_appeals_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "moderation_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid,
	"action_id" uuid,
	"appeal_id" uuid,
	"actor_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "moderation_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text DEFAULT 'report' NOT NULL,
	"target_type" "report_target_type" NOT NULL,
	"target_id" text NOT NULL,
	"target_owner_id" uuid,
	"target_title" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"assigned_to" uuid,
	"snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"first_reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "case_id" uuid;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "target_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "reports"
SET "target_snapshot" = jsonb_build_object(
  'title', "target_title",
  'excerpt', "detail",
  'legacy', true
);--> statement-breakpoint
INSERT INTO "moderation_cases" (
  "source",
  "target_type",
  "target_id",
  "target_title",
  "status",
  "snapshot",
  "first_reported_at",
  "last_reported_at",
  "created_at",
  "updated_at"
)
SELECT
  'report',
  "target_type",
  "target_id",
  (array_agg("target_title" ORDER BY "created_at" DESC))[1],
  CASE WHEN bool_or("status" = 'in_review') THEN 'in_review' ELSE 'open' END,
  jsonb_build_object(
    'title', (array_agg("target_title" ORDER BY "created_at" DESC))[1],
    'legacy', true
  ),
  min("created_at"),
  max("created_at"),
  min("created_at"),
  max("updated_at")
FROM "reports"
WHERE "status" IN ('received', 'in_review')
GROUP BY "target_type", "target_id";--> statement-breakpoint
UPDATE "reports" AS r
SET "case_id" = c."id"
FROM "moderation_cases" AS c
WHERE r."status" IN ('received', 'in_review')
  AND c."target_type" = r."target_type"
  AND c."target_id" = r."target_id"
  AND c."status" IN ('open', 'in_review');--> statement-breakpoint
INSERT INTO "moderation_cases" (
  "source",
  "target_type",
  "target_id",
  "target_title",
  "status",
  "snapshot",
  "first_reported_at",
  "last_reported_at",
  "resolved_at",
  "created_at",
  "updated_at"
)
SELECT
  'report',
  "target_type",
  "target_id",
  "target_title",
  CASE WHEN "status" = 'dismissed' THEN 'no_violation' ELSE 'actioned' END,
  jsonb_build_object('title', "target_title", 'legacy', true),
  "created_at",
  "created_at",
  COALESCE("resolved_at", "updated_at"),
  "created_at",
  "updated_at"
FROM "reports"
WHERE "status" IN ('resolved', 'dismissed');--> statement-breakpoint
UPDATE "reports" AS r
SET "case_id" = c."id"
FROM "moderation_cases" AS c
WHERE r."status" IN ('resolved', 'dismissed')
  AND c."target_type" = r."target_type"
  AND c."target_id" = r."target_id"
  AND c."created_at" = r."created_at"
  AND c."status" = CASE WHEN r."status" = 'dismissed' THEN 'no_violation' ELSE 'actioned' END;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_case_id_moderation_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."moderation_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_subject_user_id_users_id_fk" FOREIGN KEY ("subject_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_appeals" ADD CONSTRAINT "moderation_appeals_action_id_moderation_actions_id_fk" FOREIGN KEY ("action_id") REFERENCES "public"."moderation_actions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_appeals" ADD CONSTRAINT "moderation_appeals_appellant_id_users_id_fk" FOREIGN KEY ("appellant_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_appeals" ADD CONSTRAINT "moderation_appeals_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_audit_logs" ADD CONSTRAINT "moderation_audit_logs_case_id_moderation_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."moderation_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_audit_logs" ADD CONSTRAINT "moderation_audit_logs_action_id_moderation_actions_id_fk" FOREIGN KEY ("action_id") REFERENCES "public"."moderation_actions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_audit_logs" ADD CONSTRAINT "moderation_audit_logs_appeal_id_moderation_appeals_id_fk" FOREIGN KEY ("appeal_id") REFERENCES "public"."moderation_appeals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_audit_logs" ADD CONSTRAINT "moderation_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_cases" ADD CONSTRAINT "moderation_cases_target_owner_id_users_id_fk" FOREIGN KEY ("target_owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moderation_cases" ADD CONSTRAINT "moderation_cases_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moderation_actions_subject_status_idx" ON "moderation_actions" USING btree ("subject_user_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "moderation_actions_target_created_idx" ON "moderation_actions" USING btree ("target_type","target_id","created_at");--> statement-breakpoint
CREATE INDEX "moderation_actions_case_created_idx" ON "moderation_actions" USING btree ("case_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "moderation_appeals_action_appellant_idx" ON "moderation_appeals" USING btree ("action_id","appellant_id");--> statement-breakpoint
CREATE INDEX "moderation_appeals_status_submitted_idx" ON "moderation_appeals" USING btree ("status","submitted_at");--> statement-breakpoint
CREATE INDEX "moderation_audit_case_created_idx" ON "moderation_audit_logs" USING btree ("case_id","created_at");--> statement-breakpoint
CREATE INDEX "moderation_audit_entity_created_idx" ON "moderation_audit_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "moderation_cases_status_updated_idx" ON "moderation_cases" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "moderation_cases_target_idx" ON "moderation_cases" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "moderation_cases_active_target_idx" ON "moderation_cases" USING btree ("target_type","target_id") WHERE "moderation_cases"."status" in ('open', 'in_review');--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_case_id_moderation_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."moderation_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reports_case_created_idx" ON "reports" USING btree ("case_id","created_at");
