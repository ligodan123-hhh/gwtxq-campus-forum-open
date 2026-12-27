-- Compensating migration for environments that recorded 0027 before its final
-- schema was present. Keep every operation idempotent because fresh databases
-- already received these objects from 0027.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chsi_verification_credentials" (
	"request_id" uuid PRIMARY KEY NOT NULL,
	"encrypted_credential" text,
	"iv" text,
	"auth_tag" text,
	"key_version" integer DEFAULT 1 NOT NULL,
	"fingerprint" text NOT NULL,
	"credential_status" text DEFAULT 'pending' NOT NULL,
	"invalid_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"clear_after" timestamp with time zone,
	"revealed_at" timestamp with time zone,
	"revealed_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content_risk_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"content_revision" text NOT NULL,
	"risk_level" text NOT NULL,
	"risk_score" integer NOT NULL,
	"visibility" text NOT NULL,
	"reason_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rule_version" integer NOT NULL,
	"evaluator" text DEFAULT 'rules-v1' NOT NULL,
	"material_edit" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content_safety_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"literal" text NOT NULL,
	"category" text NOT NULL,
	"effect" text NOT NULL,
	"reason_code" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "recommendation_configurations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" integer NOT NULL,
	"algorithm_version" text DEFAULT 'recommendation-v1' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"weights" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"parameters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"created_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "search_operation_rules" (
	"key" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"canonical_target" text NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"boost" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"last_reason" text DEFAULT '' NOT NULL,
	"updated_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "search_query_aggregates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bucket_start" timestamp with time zone NOT NULL,
	"query_fingerprint" text NOT NULL,
	"display_query" text NOT NULL,
	"query_count" integer DEFAULT 1 NOT NULL,
	"result_count" integer DEFAULT 0 NOT NULL,
	"no_result_count" integer DEFAULT 0 NOT NULL,
	"action_hit_count" integer DEFAULT 0 NOT NULL,
	"top_result_type" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "moderation_risk_level" text DEFAULT 'LOW' NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "moderation_visibility" text DEFAULT 'public' NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "moderation_risk_score" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "moderation_reason_codes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "moderation_rule_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "moderation_evaluated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "feed_session_items" ADD COLUMN IF NOT EXISTS "score_explanation" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "feed_session_items" ADD COLUMN IF NOT EXISTS "strategy" text DEFAULT 'exploitation' NOT NULL;--> statement-breakpoint
ALTER TABLE "feed_session_items" ADD COLUMN IF NOT EXISTS "configuration_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "moderation_risk_level" text DEFAULT 'LOW' NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "moderation_visibility" text DEFAULT 'public' NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "moderation_risk_score" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "moderation_reason_codes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "moderation_rule_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "moderation_evaluated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "search_eligible" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "recommendation_eligible" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD COLUMN IF NOT EXISTS "institution" text DEFAULT '广东外语外贸大学' NOT NULL;--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'chsi_verification_credentials_request_id_verification_requests_id_fk'
			AND conrelid = 'public.chsi_verification_credentials'::regclass
	) THEN
		ALTER TABLE "chsi_verification_credentials"
			ADD CONSTRAINT "chsi_verification_credentials_request_id_verification_requests_id_fk"
			FOREIGN KEY ("request_id") REFERENCES "public"."verification_requests"("id")
			ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'chsi_verification_credentials_revealed_by_staff_id_staff_accounts_id_fk'
			AND conrelid = 'public.chsi_verification_credentials'::regclass
	) THEN
		ALTER TABLE "chsi_verification_credentials"
			ADD CONSTRAINT "chsi_verification_credentials_revealed_by_staff_id_staff_accounts_id_fk"
			FOREIGN KEY ("revealed_by_staff_id") REFERENCES "public"."staff_accounts"("id")
			ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'content_safety_rules_key_unique'
			AND conrelid = 'public.content_safety_rules'::regclass
	) THEN
		ALTER TABLE "content_safety_rules"
			ADD CONSTRAINT "content_safety_rules_key_unique" UNIQUE ("key");
	END IF;
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'content_safety_rules_literal_length_check'
			AND conrelid = 'public.content_safety_rules'::regclass
	) THEN
		ALTER TABLE "content_safety_rules"
			ADD CONSTRAINT "content_safety_rules_literal_length_check"
			CHECK (char_length("literal") between 2 and 80);
	END IF;
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'content_safety_rules_updated_by_staff_id_staff_accounts_id_fk'
			AND conrelid = 'public.content_safety_rules'::regclass
	) THEN
		ALTER TABLE "content_safety_rules"
			ADD CONSTRAINT "content_safety_rules_updated_by_staff_id_staff_accounts_id_fk"
			FOREIGN KEY ("updated_by_staff_id") REFERENCES "public"."staff_accounts"("id")
			ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'recommendation_configurations_version_unique'
			AND conrelid = 'public.recommendation_configurations'::regclass
	) THEN
		ALTER TABLE "recommendation_configurations"
			ADD CONSTRAINT "recommendation_configurations_version_unique" UNIQUE ("version");
	END IF;
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'recommendation_configurations_created_by_staff_id_staff_accounts_id_fk'
			AND conrelid = 'public.recommendation_configurations'::regclass
	) THEN
		ALTER TABLE "recommendation_configurations"
			ADD CONSTRAINT "recommendation_configurations_created_by_staff_id_staff_accounts_id_fk"
			FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff_accounts"("id")
			ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'search_operation_rules_boost_check'
			AND conrelid = 'public.search_operation_rules'::regclass
	) THEN
		ALTER TABLE "search_operation_rules"
			ADD CONSTRAINT "search_operation_rules_boost_check" CHECK ("boost" between -20 and 20);
	END IF;
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'search_operation_rules_updated_by_staff_id_staff_accounts_id_fk'
			AND conrelid = 'public.search_operation_rules'::regclass
	) THEN
		ALTER TABLE "search_operation_rules"
			ADD CONSTRAINT "search_operation_rules_updated_by_staff_id_staff_accounts_id_fk"
			FOREIGN KEY ("updated_by_staff_id") REFERENCES "public"."staff_accounts"("id")
			ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chsi_credential_fingerprint_status_idx" ON "chsi_verification_credentials" USING btree ("fingerprint", "credential_status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chsi_credential_cleanup_idx" ON "chsi_verification_credentials" USING btree ("credential_status", "expires_at", "clear_after");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "content_risk_revision_idx" ON "content_risk_evaluations" USING btree ("target_type", "target_id", "content_revision");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "content_risk_queue_idx" ON "content_risk_evaluations" USING btree ("risk_level", "visibility", "created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "content_safety_rules_enabled_effect_idx" ON "content_safety_rules" USING btree ("enabled", "effect", "updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "recommendation_active_configuration_idx" ON "recommendation_configurations" USING btree ("status") WHERE "status" = 'active';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "search_operation_rules_kind_enabled_idx" ON "search_operation_rules" USING btree ("kind", "enabled", "updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "search_query_bucket_fingerprint_idx" ON "search_query_aggregates" USING btree ("bucket_start", "query_fingerprint");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "search_query_aggregate_expiry_idx" ON "search_query_aggregates" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "posts_discovery_eligibility_idx" ON "posts" USING btree ("search_eligible", "recommendation_eligible", "moderation_visibility", "created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "posts_title_trgm_idx" ON "posts" USING gin (lower("title") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "profiles_nickname_trgm_idx" ON "profiles" USING gin (lower("nickname") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_handle_trgm_idx" ON "users" USING gin (lower("handle") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "circles_name_trgm_idx" ON "circles" USING gin (lower("name") gin_trgm_ops);
