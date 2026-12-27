CREATE TABLE "platform_policy_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"policy_key" text DEFAULT 'community_guidelines' NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"content" text NOT NULL,
	"created_by" uuid NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "dm_pair_key" text;--> statement-breakpoint
UPDATE "conversations" AS "conversation"
SET "dm_pair_key" = "pairs"."pair_key"
FROM (
	SELECT
		"conversation_members"."conversation_id",
		string_agg(
			DISTINCT "conversation_members"."user_id"::text,
			':' ORDER BY "conversation_members"."user_id"::text
		) AS "pair_key"
	FROM "conversation_members"
	INNER JOIN "conversations"
		ON "conversations"."id" = "conversation_members"."conversation_id"
	WHERE "conversations"."type" = 'dm'
	GROUP BY "conversation_members"."conversation_id"
	HAVING count(DISTINCT "conversation_members"."user_id") = 2
) AS "pairs"
WHERE "conversation"."id" = "pairs"."conversation_id";--> statement-breakpoint
CREATE TEMP TABLE "dm_conversation_merge_map" ON COMMIT DROP AS
SELECT
	"id" AS "source_id",
	first_value("id") OVER (
		PARTITION BY "dm_pair_key"
		ORDER BY
			CASE "request_status"
				WHEN 'accepted' THEN 2
				WHEN 'pending' THEN 1
				ELSE 0
			END DESC,
			"updated_at" DESC,
			"created_at" ASC,
			"id" ASC
	) AS "canonical_id"
FROM "conversations"
WHERE "type" = 'dm' AND "dm_pair_key" IS NOT NULL;--> statement-breakpoint
WITH "merged_conversations" AS (
	SELECT
		"map"."canonical_id",
		(array_agg(
			"conversation"."request_status"
			ORDER BY
				CASE "conversation"."request_status"
					WHEN 'accepted' THEN 2
					WHEN 'pending' THEN 1
					ELSE 0
				END DESC,
				"conversation"."updated_at" DESC
		))[1] AS "request_status",
		(array_agg(
			"conversation"."requested_by_id"
			ORDER BY
				CASE "conversation"."request_status"
					WHEN 'accepted' THEN 2
					WHEN 'pending' THEN 1
					ELSE 0
				END DESC,
				"conversation"."updated_at" DESC
		) FILTER (WHERE "conversation"."requested_by_id" IS NOT NULL))[1]
			AS "requested_by_id",
		CASE
			WHEN bool_or("conversation"."closed_at" IS NULL) THEN NULL
			ELSE max("conversation"."closed_at")
		END AS "closed_at",
		max("conversation"."updated_at") AS "updated_at"
	FROM "dm_conversation_merge_map" AS "map"
	INNER JOIN "conversations" AS "conversation"
		ON "conversation"."id" = "map"."source_id"
	GROUP BY "map"."canonical_id"
)
UPDATE "conversations" AS "canonical"
SET
	"request_status" = "merged"."request_status",
	"requested_by_id" = CASE
		WHEN "merged"."request_status" = 'pending'
			THEN "merged"."requested_by_id"
		ELSE NULL
	END,
	"closed_at" = "merged"."closed_at",
	"updated_at" = "merged"."updated_at"
FROM "merged_conversations" AS "merged"
WHERE "canonical"."id" = "merged"."canonical_id";--> statement-breakpoint
UPDATE "messages" AS "message"
SET "conversation_id" = "map"."canonical_id"
FROM "dm_conversation_merge_map" AS "map"
WHERE
	"message"."conversation_id" = "map"."source_id"
	AND "map"."source_id" <> "map"."canonical_id";--> statement-breakpoint
UPDATE "workflow_records" AS "workflow"
SET "conversation_id" = "map"."canonical_id"
FROM "dm_conversation_merge_map" AS "map"
WHERE
	"workflow"."conversation_id" = "map"."source_id"
	AND "map"."source_id" <> "map"."canonical_id";--> statement-breakpoint
INSERT INTO "conversation_members" (
	"conversation_id",
	"user_id",
	"last_read_message_id",
	"muted",
	"pinned",
	"archived_at",
	"joined_at"
)
SELECT
	"map"."canonical_id",
	"member"."user_id",
	(array_agg(
		"member"."last_read_message_id"
		ORDER BY "last_read_message"."created_at" DESC NULLS LAST
	))[1],
	bool_or("member"."muted"),
	bool_or("member"."pinned"),
	CASE
		WHEN bool_or("member"."archived_at" IS NULL) THEN NULL
		ELSE max("member"."archived_at")
	END,
	min("member"."joined_at")
FROM "dm_conversation_merge_map" AS "map"
INNER JOIN "conversation_members" AS "member"
	ON "member"."conversation_id" = "map"."source_id"
LEFT JOIN "messages" AS "last_read_message"
	ON "last_read_message"."id" = "member"."last_read_message_id"
GROUP BY "map"."canonical_id", "member"."user_id"
ON CONFLICT ("conversation_id", "user_id") DO UPDATE SET
	"last_read_message_id" = EXCLUDED."last_read_message_id",
	"muted" = EXCLUDED."muted",
	"pinned" = EXCLUDED."pinned",
	"archived_at" = EXCLUDED."archived_at",
	"joined_at" = EXCLUDED."joined_at";--> statement-breakpoint
DELETE FROM "conversation_members" AS "member"
USING "dm_conversation_merge_map" AS "map"
WHERE
	"member"."conversation_id" = "map"."source_id"
	AND "map"."source_id" <> "map"."canonical_id";--> statement-breakpoint
DELETE FROM "conversations" AS "conversation"
USING "dm_conversation_merge_map" AS "map"
WHERE
	"conversation"."id" = "map"."source_id"
	AND "map"."source_id" <> "map"."canonical_id";--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "audience" text DEFAULT 'community' NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_policy_versions" ADD CONSTRAINT "platform_policy_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_policy_versions" ADD CONSTRAINT "platform_policy_versions_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "platform_policy_key_version_idx" ON "platform_policy_versions" USING btree ("policy_key","version");--> statement-breakpoint
CREATE INDEX "platform_policy_status_published_idx" ON "platform_policy_versions" USING btree ("policy_key","status","published_at");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_dm_pair_idx" ON "conversations" USING btree ("dm_pair_key") WHERE "conversations"."type" = 'dm' and "conversations"."dm_pair_key" is not null;--> statement-breakpoint
CREATE INDEX "sessions_user_audience_idx" ON "sessions" USING btree ("user_id","audience");
