CREATE TABLE "badge_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_key" text NOT NULL,
	"metric_key" text NOT NULL,
	"delta" integer DEFAULT 1 NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badge_events_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE TABLE "badge_level_unlocks" (
	"user_id" uuid NOT NULL,
	"badge_id" text NOT NULL,
	"level" integer NOT NULL,
	"unlocked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "badge_level_unlocks_user_id_badge_id_level_pk" PRIMARY KEY("user_id","badge_id","level")
);
--> statement-breakpoint
CREATE TABLE "badge_showcase_slots" (
	"user_id" uuid NOT NULL,
	"slot" integer NOT NULL,
	"badge_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badge_showcase_slots_user_id_slot_pk" PRIMARY KEY("user_id","slot")
);
--> statement-breakpoint
CREATE TABLE "comment_likes" (
	"comment_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comment_likes_comment_id_user_id_pk" PRIMARY KEY("comment_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "feed_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"session_id" uuid,
	"event_type" text NOT NULL,
	"event_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_events_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE TABLE "feed_session_items" (
	"session_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"score" integer NOT NULL,
	CONSTRAINT "feed_session_items_session_id_position_pk" PRIMARY KEY("session_id","position")
);
--> statement-breakpoint
CREATE TABLE "feed_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"filter_type" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_roles" (
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_roles_user_id_role_pk" PRIMARY KEY("user_id","role")
);
--> statement-breakpoint
CREATE TABLE "verification_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification_evidence" (
	"request_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "verification_evidence_request_id_media_id_pk" PRIMARY KEY("request_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "verification_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text DEFAULT 'campus_identity' NOT NULL,
	"campus_email" text NOT NULL,
	"college" text NOT NULL,
	"year" text NOT NULL,
	"stage" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"review_note" text DEFAULT '' NOT NULL,
	"reviewer_id" uuid,
	"submitted_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workflow_confirmations" (
	"workflow_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_confirmations_workflow_id_user_id_pk" PRIMARY KEY("workflow_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "kind" text DEFAULT 'achievement' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "criteria_text" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "unit" text DEFAULT '次' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_badges" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "badge_events" ADD CONSTRAINT "badge_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_level_unlocks" ADD CONSTRAINT "badge_level_unlocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_level_unlocks" ADD CONSTRAINT "badge_level_unlocks_badge_id_badge_definitions_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badge_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_showcase_slots" ADD CONSTRAINT "badge_showcase_slots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "badge_showcase_slots" ADD CONSTRAINT "badge_showcase_slots_badge_id_badge_definitions_id_fk" FOREIGN KEY ("badge_id") REFERENCES "public"."badge_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_events" ADD CONSTRAINT "feed_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_events" ADD CONSTRAINT "feed_events_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_events" ADD CONSTRAINT "feed_events_session_id_feed_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."feed_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_session_items" ADD CONSTRAINT "feed_session_items_session_id_feed_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."feed_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_session_items" ADD CONSTRAINT "feed_session_items_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_sessions" ADD CONSTRAINT "feed_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_audit_logs" ADD CONSTRAINT "verification_audit_logs_request_id_verification_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."verification_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_audit_logs" ADD CONSTRAINT "verification_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_evidence" ADD CONSTRAINT "verification_evidence_request_id_verification_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."verification_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_evidence" ADD CONSTRAINT "verification_evidence_media_id_media_assets_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_confirmations" ADD CONSTRAINT "workflow_confirmations_workflow_id_workflow_records_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflow_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_confirmations" ADD CONSTRAINT "workflow_confirmations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "badge_events_user_metric_idx" ON "badge_events" USING btree ("user_id","metric_key","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "badge_showcase_user_badge_idx" ON "badge_showcase_slots" USING btree ("user_id","badge_id");--> statement-breakpoint
CREATE INDEX "comment_likes_user_idx" ON "comment_likes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "feed_events_user_post_created_idx" ON "feed_events" USING btree ("user_id","post_id","created_at");--> statement-breakpoint
CREATE INDEX "feed_events_user_type_created_idx" ON "feed_events" USING btree ("user_id","event_type","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "feed_session_post_idx" ON "feed_session_items" USING btree ("session_id","post_id");--> statement-breakpoint
CREATE INDEX "feed_sessions_user_expires_idx" ON "feed_sessions" USING btree ("user_id","expires_at");--> statement-breakpoint
CREATE INDEX "verification_audit_request_idx" ON "verification_audit_logs" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "verification_evidence_position_idx" ON "verification_evidence" USING btree ("request_id","position");--> statement-breakpoint
CREATE INDEX "verification_user_status_idx" ON "verification_requests" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "verification_status_created_idx" ON "verification_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_entity_participant_idx" ON "workflow_records" USING btree ("entity_type","entity_id","participant_id");
--> statement-breakpoint
INSERT INTO "badge_showcase_slots" ("user_id", "slot", "badge_id")
SELECT "user_id", 1, "badge_id" FROM "user_badges"
WHERE "primary" = true AND "visible" = true AND "level" > 0 AND "badge_id" <> 'campus-verified'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DELETE FROM "user_badges" WHERE "badge_id" = 'campus-verified';
--> statement-breakpoint
DELETE FROM "badge_definitions" WHERE "id" = 'campus-verified';
--> statement-breakpoint
ALTER TABLE "badge_showcase_slots" ADD CONSTRAINT "badge_showcase_slot_range" CHECK ("slot" BETWEEN 1 AND 3);
--> statement-breakpoint
ALTER TABLE "user_badges" ADD CONSTRAINT "user_badges_level_range" CHECK ("level" BETWEEN 0 AND 5);
--> statement-breakpoint
CREATE UNIQUE INDEX "verification_one_open_idx" ON "verification_requests" ("user_id", "type") WHERE "status" IN ('draft', 'pending', 'needs_changes', 'approved');
