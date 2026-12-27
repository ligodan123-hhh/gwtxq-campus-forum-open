ALTER TABLE "platform_feature_flags" ADD COLUMN "rollout_status" text DEFAULT 'OFF' NOT NULL;--> statement-breakpoint
UPDATE "platform_feature_flags"
SET "rollout_status" = CASE WHEN "enabled" THEN 'PUBLIC' ELSE 'OFF' END;
