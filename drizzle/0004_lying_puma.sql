CREATE TYPE "public"."campus_access_status" AS ENUM('unverified', 'pending', 'needs_changes', 'approved', 'rejected', 'revoked');--> statement-breakpoint
CREATE TABLE "verified_profile_claims" (
	"user_id" uuid NOT NULL,
	"claim_type" text NOT NULL,
	"value" text NOT NULL,
	"request_id" uuid NOT NULL,
	"verified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "verified_profile_claims_user_id_claim_type_pk" PRIMARY KEY("user_id","claim_type")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "campus_access_status" "campus_access_status" DEFAULT 'unverified' NOT NULL;--> statement-breakpoint
ALTER TABLE "verified_profile_claims" ADD CONSTRAINT "verified_profile_claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verified_profile_claims" ADD CONSTRAINT "verified_profile_claims_request_id_verification_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."verification_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
UPDATE "users" AS u
SET "campus_access_status" = 'approved'
WHERE EXISTS (
	SELECT 1 FROM "user_badges" AS ub
	WHERE ub."user_id" = u."id"
		AND ub."badge_id" = 'campus-identity'
		AND ub."status" = 'active'
);--> statement-breakpoint
INSERT INTO "verified_profile_claims" ("user_id", "claim_type", "value", "request_id", "verified_at")
SELECT DISTINCT ON (vr."user_id", claim."claim_type")
	vr."user_id", claim."claim_type", claim."value", vr."id", COALESCE(vr."decided_at", vr."updated_at")
FROM "verification_requests" AS vr
CROSS JOIN LATERAL (
	VALUES ('college'::text, vr."college"), ('year'::text, vr."year")
) AS claim("claim_type", "value")
WHERE vr."status" = 'approved' AND claim."value" <> ''
ORDER BY vr."user_id", claim."claim_type", vr."decided_at" DESC NULLS LAST
ON CONFLICT ("user_id", "claim_type") DO NOTHING;--> statement-breakpoint
DROP INDEX IF EXISTS "verification_one_open_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "verification_one_open_idx" ON "verification_requests" ("user_id", "type") WHERE "status" IN ('draft', 'pending', 'needs_changes');--> statement-breakpoint
WITH circle_mapping AS (
	SELECT duplicate."id" AS duplicate_id, target."id" AS target_id
	FROM (VALUES
		('food-map', 'buddy'),
		('secondhand-market', 'market'),
		('lost-found-help', 'lost-found')
	) AS mapping(duplicate_slug, target_slug)
	JOIN "circles" AS duplicate ON duplicate."slug" = mapping.duplicate_slug
	JOIN "circles" AS target ON target."slug" = mapping.target_slug
)
UPDATE "posts" AS p
SET "circle_id" = circle_mapping.target_id
FROM circle_mapping
WHERE p."circle_id" = circle_mapping.duplicate_id;--> statement-breakpoint
WITH circle_mapping AS (
	SELECT duplicate."id" AS duplicate_id, target."id" AS target_id
	FROM (VALUES
		('food-map', 'buddy'),
		('secondhand-market', 'market'),
		('lost-found-help', 'lost-found')
	) AS mapping(duplicate_slug, target_slug)
	JOIN "circles" AS duplicate ON duplicate."slug" = mapping.duplicate_slug
	JOIN "circles" AS target ON target."slug" = mapping.target_slug
)
INSERT INTO "circle_members" ("circle_id", "user_id", "role", "joined_at")
SELECT circle_mapping.target_id, members."user_id", 'member', members."joined_at"
FROM "circle_members" AS members
JOIN circle_mapping ON members."circle_id" = circle_mapping.duplicate_id
ON CONFLICT ("circle_id", "user_id") DO NOTHING;--> statement-breakpoint
DELETE FROM "circles" WHERE "slug" IN ('food-map', 'secondhand-market', 'lost-found-help');--> statement-breakpoint
UPDATE "circles"
SET "name" = '英语口语练习圈',
	"description" = '围绕英语口语练习、主题讨论和长期打卡的学习圈。'
WHERE "slug" = 'language-partners';--> statement-breakpoint
DELETE FROM "notifications"
WHERE "event_key" LIKE 'verification:%:approved:%';
