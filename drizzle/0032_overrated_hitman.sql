CREATE TABLE "growth_contribution_facts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"rule_key" text NOT NULL,
	"badge_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content_safety_rules" ADD COLUMN "match_mode" text DEFAULT 'literal' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_safety_rules" ADD COLUMN "severity" text DEFAULT 'medium' NOT NULL;--> statement-breakpoint
ALTER TABLE "content_safety_rules" ADD COLUMN "allowlist" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "content_safety_rules" ADD COLUMN "scopes" jsonb DEFAULT '["post","comment"]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "presentation" text DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "presented_at" timestamp with time zone;--> statement-breakpoint
UPDATE "content_safety_rules"
SET "severity" = CASE
  WHEN "effect" = 'BLOCK' THEN 'high'
  WHEN "effect" = 'REVIEW' THEN 'medium'
  ELSE 'low'
END;--> statement-breakpoint
UPDATE "posts"
SET
  "audit_status" = 'approved',
  "moderation_visibility" = 'public',
  "search_eligible" = true,
  "recommendation_eligible" = true,
  "updated_at" = now()
WHERE
  "audit_status" = 'pending'
  AND "moderation_risk_level" = 'LOW'
  AND "deleted_at" IS NULL;--> statement-breakpoint
UPDATE "comments"
SET
  "audit_status" = 'approved',
  "moderation_visibility" = 'public',
  "updated_at" = now()
WHERE
  "audit_status" = 'pending'
  AND "moderation_risk_level" = 'LOW'
  AND "deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "growth_contribution_facts" ADD CONSTRAINT "growth_contribution_facts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "growth_contribution_facts" ADD CONSTRAINT "growth_contribution_facts_badge_id_badge_definitions_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badge_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "growth_contribution_source_badge_idx" ON "growth_contribution_facts" USING btree ("user_id","badge_id","source_type","source_id");--> statement-breakpoint
CREATE INDEX "growth_contribution_user_rule_status_idx" ON "growth_contribution_facts" USING btree ("user_id","rule_key","status");
