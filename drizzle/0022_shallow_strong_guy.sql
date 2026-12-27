CREATE TABLE "account_blocks" (
	"blocker_account_id" uuid NOT NULL,
	"blocked_account_id" uuid NOT NULL,
	"operated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_blocks_blocker_account_id_blocked_account_id_pk" PRIMARY KEY("blocker_account_id","blocked_account_id"),
	CONSTRAINT "account_blocks_not_self_check" CHECK ("account_blocks"."blocker_account_id" <> "account_blocks"."blocked_account_id")
);
--> statement-breakpoint
CREATE TABLE "account_follows" (
	"follower_account_id" uuid NOT NULL,
	"followed_account_id" uuid NOT NULL,
	"operated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_follows_follower_account_id_followed_account_id_pk" PRIMARY KEY("follower_account_id","followed_account_id"),
	CONSTRAINT "account_follows_not_self_check" CHECK ("account_follows"."follower_account_id" <> "account_follows"."followed_account_id")
);
--> statement-breakpoint
CREATE TABLE "community_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"user_id" uuid,
	"organization_id" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_accounts_subject_check" CHECK (("community_accounts"."kind" = 'person' and "community_accounts"."user_id" is not null and "community_accounts"."organization_id" is null) or ("community_accounts"."kind" = 'entity' and "community_accounts"."organization_id" is not null and "community_accounts"."user_id" is null))
);
--> statement-breakpoint
CREATE TABLE "conversation_account_members" (
	"conversation_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"added_by_user_id" uuid,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_account_members_conversation_id_account_id_pk" PRIMARY KEY("conversation_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "post_coauthors" (
	"post_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_coauthors_post_id_account_id_pk" PRIMARY KEY("post_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "post_schedule_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"result_note" text DEFAULT '' NOT NULL,
	"executed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_schedule_executions_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "profile_private_details" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"encrypted_payload" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "requested_by_account_id" uuid;--> statement-breakpoint
ALTER TABLE "drafts" ADD COLUMN "acting_account_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "sender_account_id" uuid;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "author_account_id" uuid;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "publication_state" text DEFAULT 'published' NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "scheduled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "comment_permission" text DEFAULT 'everyone' NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "content_disclosure" text DEFAULT 'original' NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "source_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "cover_media_id" uuid;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "location_label" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "current_region" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "campus_location" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "languages" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "social_goal" text;--> statement-breakpoint
INSERT INTO "community_accounts" ("kind", "user_id", "created_at", "updated_at")
SELECT 'person', "id", "created_at", now()
FROM "users";--> statement-breakpoint
INSERT INTO "community_accounts" ("kind", "organization_id", "created_at", "updated_at")
SELECT 'entity', "id", "created_at", now()
FROM "organizations";--> statement-breakpoint
UPDATE "posts" AS p
SET "author_account_id" = ca."id"
FROM "community_accounts" AS ca
WHERE (
  p."organization_id" IS NOT NULL
  AND ca."kind" = 'entity'
  AND ca."organization_id" = p."organization_id"
) OR (
  p."organization_id" IS NULL
  AND ca."kind" = 'person'
  AND ca."user_id" = p."author_id"
);--> statement-breakpoint
UPDATE "posts"
SET "published_at" = COALESCE("published_at", "created_at")
WHERE "publication_state" = 'published';--> statement-breakpoint
UPDATE "messages" AS m
SET "sender_account_id" = ca."id"
FROM "community_accounts" AS ca
WHERE ca."kind" = 'person' AND ca."user_id" = m."sender_id";--> statement-breakpoint
UPDATE "drafts" AS d
SET "acting_account_id" = ca."id"
FROM "community_accounts" AS ca
WHERE ca."kind" = 'person' AND ca."user_id" = d."user_id";--> statement-breakpoint
UPDATE "conversations" AS c
SET "requested_by_account_id" = ca."id"
FROM "community_accounts" AS ca
WHERE ca."kind" = 'person' AND ca."user_id" = c."requested_by_id";--> statement-breakpoint
INSERT INTO "conversation_account_members" (
  "conversation_id",
  "account_id",
  "added_by_user_id",
  "joined_at"
)
SELECT cm."conversation_id", ca."id", cm."user_id", cm."joined_at"
FROM "conversation_members" AS cm
INNER JOIN "community_accounts" AS ca
  ON ca."kind" = 'person' AND ca."user_id" = cm."user_id"
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "account_follows" (
  "follower_account_id",
  "followed_account_id",
  "operated_by_user_id",
  "created_at"
)
SELECT follower."id", followed."id", f."follower_id", f."created_at"
FROM "follows" AS f
INNER JOIN "community_accounts" AS follower
  ON follower."kind" = 'person' AND follower."user_id" = f."follower_id"
INNER JOIN "community_accounts" AS followed
  ON followed."kind" = 'person' AND followed."user_id" = f."followed_id"
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "account_blocks" (
  "blocker_account_id",
  "blocked_account_id",
  "operated_by_user_id",
  "created_at"
)
SELECT blocker."id", blocked."id", b."blocker_id", b."created_at"
FROM "blocks" AS b
INNER JOIN "community_accounts" AS blocker
  ON blocker."kind" = 'person' AND blocker."user_id" = b."blocker_id"
INNER JOIN "community_accounts" AS blocked
  ON blocked."kind" = 'person' AND blocked."user_id" = b."blocked_id"
ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "account_blocks" ADD CONSTRAINT "account_blocks_blocker_account_id_community_accounts_id_fk" FOREIGN KEY ("blocker_account_id") REFERENCES "public"."community_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_blocks" ADD CONSTRAINT "account_blocks_blocked_account_id_community_accounts_id_fk" FOREIGN KEY ("blocked_account_id") REFERENCES "public"."community_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_blocks" ADD CONSTRAINT "account_blocks_operated_by_user_id_users_id_fk" FOREIGN KEY ("operated_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_follows" ADD CONSTRAINT "account_follows_follower_account_id_community_accounts_id_fk" FOREIGN KEY ("follower_account_id") REFERENCES "public"."community_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_follows" ADD CONSTRAINT "account_follows_followed_account_id_community_accounts_id_fk" FOREIGN KEY ("followed_account_id") REFERENCES "public"."community_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_follows" ADD CONSTRAINT "account_follows_operated_by_user_id_users_id_fk" FOREIGN KEY ("operated_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_accounts" ADD CONSTRAINT "community_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_accounts" ADD CONSTRAINT "community_accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_account_members" ADD CONSTRAINT "conversation_account_members_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_account_members" ADD CONSTRAINT "conversation_account_members_account_id_community_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."community_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_account_members" ADD CONSTRAINT "conversation_account_members_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_coauthors" ADD CONSTRAINT "post_coauthors_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_coauthors" ADD CONSTRAINT "post_coauthors_account_id_community_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."community_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_coauthors" ADD CONSTRAINT "post_coauthors_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_schedule_executions" ADD CONSTRAINT "post_schedule_executions_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_private_details" ADD CONSTRAINT "profile_private_details_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_follows_followed_idx" ON "account_follows" USING btree ("followed_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "community_accounts_user_idx" ON "community_accounts" USING btree ("user_id") WHERE "community_accounts"."user_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "community_accounts_organization_idx" ON "community_accounts" USING btree ("organization_id") WHERE "community_accounts"."organization_id" is not null;--> statement-breakpoint
CREATE INDEX "conversation_account_members_account_idx" ON "conversation_account_members" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "post_coauthors_account_status_idx" ON "post_coauthors" USING btree ("account_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "post_schedule_post_idx" ON "post_schedule_executions" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "post_schedule_due_status_idx" ON "post_schedule_executions" USING btree ("status","due_at");--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_requested_by_account_id_community_accounts_id_fk" FOREIGN KEY ("requested_by_account_id") REFERENCES "public"."community_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_acting_account_id_community_accounts_id_fk" FOREIGN KEY ("acting_account_id") REFERENCES "public"."community_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_account_id_community_accounts_id_fk" FOREIGN KEY ("sender_account_id") REFERENCES "public"."community_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_author_account_id_community_accounts_id_fk" FOREIGN KEY ("author_account_id") REFERENCES "public"."community_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "drafts_account_updated_idx" ON "drafts" USING btree ("acting_account_id","updated_at");--> statement-breakpoint
CREATE INDEX "messages_sender_account_created_idx" ON "messages" USING btree ("sender_account_id","created_at");--> statement-breakpoint
CREATE INDEX "posts_author_account_created_idx" ON "posts" USING btree ("author_account_id","created_at");--> statement-breakpoint
CREATE INDEX "posts_publication_schedule_idx" ON "posts" USING btree ("publication_state","scheduled_at");
