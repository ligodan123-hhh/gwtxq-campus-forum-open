ALTER TABLE "circles" ADD COLUMN "lifecycle_status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "circles" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "circles" ADD COLUMN "archive_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "circles_discovery_lifecycle_idx" ON "circles" USING btree ("lifecycle_status","audit_status","visibility","created_at");--> statement-breakpoint
CREATE INDEX "circles_owner_lifecycle_idx" ON "circles" USING btree ("owner_id","lifecycle_status","audit_status");