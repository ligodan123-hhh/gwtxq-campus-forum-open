CREATE TABLE "collection_folder_items" (
	"folder_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_folder_items_folder_id_post_id_pk" PRIMARY KEY("folder_id","post_id")
);
--> statement-breakpoint
CREATE TABLE "collection_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_folders_id_user_unique" UNIQUE("id","user_id"),
	CONSTRAINT "collection_folders_position_check" CHECK ("collection_folders"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "platform_announcement_receipts" (
	"announcement_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"read_at" timestamp with time zone,
	"dismissed_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_announcement_receipts_announcement_id_user_id_pk" PRIMARY KEY("announcement_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "platform_announcement_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"announcement_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"created_by_staff_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"kind" text DEFAULT 'normal' NOT NULL,
	"audience" text DEFAULT 'everyone' NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	"created_by_staff_id" uuid NOT NULL,
	"updated_by_staff_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_announcements_key_unique" UNIQUE("key"),
	CONSTRAINT "platform_announcements_priority_check" CHECK ("platform_announcements"."priority" >= 0 and "platform_announcements"."priority" <= 100),
	CONSTRAINT "platform_announcements_version_check" CHECK ("platform_announcements"."current_version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "platform_circuit_breakers" (
	"key" text PRIMARY KEY NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"last_idempotency_key" text,
	"updated_by_staff_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_policy_acknowledgements" (
	"policy_version_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"acknowledged_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_policy_acknowledgements_policy_version_id_user_id_pk" PRIMARY KEY("policy_version_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "promotion_credit_buckets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_id" text NOT NULL,
	"granted" integer NOT NULL,
	"available" integer NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"consumed" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotion_credit_buckets_balance_check" CHECK ("promotion_credit_buckets"."granted" >= 0 and "promotion_credit_buckets"."available" >= 0 and "promotion_credit_buckets"."reserved" >= 0 and "promotion_credit_buckets"."consumed" >= 0 and ("promotion_credit_buckets"."available" + "promotion_credit_buckets"."reserved" + "promotion_credit_buckets"."consumed") <= "promotion_credit_buckets"."granted")
);
--> statement-breakpoint
CREATE TABLE "promotion_credit_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bucket_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"promotion_order_id" uuid,
	"event_type" text NOT NULL,
	"available_delta" integer DEFAULT 0 NOT NULL,
	"reserved_delta" integer DEFAULT 0 NOT NULL,
	"consumed_delta" integer DEFAULT 0 NOT NULL,
	"idempotency_key" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotion_credit_entries_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "platform_policy_versions" ADD COLUMN "requires_acknowledgement" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_events" ADD COLUMN "viewer_id" uuid;--> statement-breakpoint
ALTER TABLE "promotion_events" ADD COLUMN "eligible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_events" ADD COLUMN "visible_permille" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_events" ADD COLUMN "visible_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_orders" ADD COLUMN "requested_impressions" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_orders" ADD COLUMN "reserved_impressions" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_orders" ADD COLUMN "delivered_impressions" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_orders" ADD COLUMN "released_impressions" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_orders" ADD COLUMN "targeting" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "promotion_orders" ADD COLUMN "review_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "collection_folder_items" ADD CONSTRAINT "collection_folder_items_owner_fk" FOREIGN KEY ("folder_id","user_id") REFERENCES "public"."collection_folders"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_folder_items" ADD CONSTRAINT "collection_folder_items_saved_post_fk" FOREIGN KEY ("post_id","user_id") REFERENCES "public"."saved_posts"("post_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_folders" ADD CONSTRAINT "collection_folders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_announcement_receipts" ADD CONSTRAINT "platform_announcement_receipts_announcement_id_platform_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."platform_announcements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_announcement_receipts" ADD CONSTRAINT "platform_announcement_receipts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_announcement_versions" ADD CONSTRAINT "platform_announcement_versions_announcement_id_platform_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."platform_announcements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_announcement_versions" ADD CONSTRAINT "platform_announcement_versions_created_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_announcements" ADD CONSTRAINT "platform_announcements_created_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_announcements" ADD CONSTRAINT "platform_announcements_updated_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("updated_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_circuit_breakers" ADD CONSTRAINT "platform_circuit_breakers_updated_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("updated_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_policy_acknowledgements" ADD CONSTRAINT "platform_policy_acknowledgements_policy_version_id_platform_policy_versions_id_fk" FOREIGN KEY ("policy_version_id") REFERENCES "public"."platform_policy_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_policy_acknowledgements" ADD CONSTRAINT "platform_policy_acknowledgements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_credit_buckets" ADD CONSTRAINT "promotion_credit_buckets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_credit_entries" ADD CONSTRAINT "promotion_credit_entries_bucket_id_promotion_credit_buckets_id_fk" FOREIGN KEY ("bucket_id") REFERENCES "public"."promotion_credit_buckets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_credit_entries" ADD CONSTRAINT "promotion_credit_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_credit_entries" ADD CONSTRAINT "promotion_credit_entries_promotion_order_id_promotion_orders_id_fk" FOREIGN KEY ("promotion_order_id") REFERENCES "public"."promotion_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collection_folder_items_post_idx" ON "collection_folder_items" USING btree ("post_id");--> statement-breakpoint
CREATE UNIQUE INDEX "collection_folders_user_name_idx" ON "collection_folders" USING btree ("user_id",lower("name"));--> statement-breakpoint
CREATE INDEX "collection_folders_user_position_idx" ON "collection_folders" USING btree ("user_id","position");--> statement-breakpoint
CREATE INDEX "platform_announcement_receipt_user_idx" ON "platform_announcement_receipts" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_announcement_version_idx" ON "platform_announcement_versions" USING btree ("announcement_id","version");--> statement-breakpoint
CREATE INDEX "platform_announcements_delivery_idx" ON "platform_announcements" USING btree ("status","kind","starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "platform_announcements_priority_idx" ON "platform_announcements" USING btree ("priority","updated_at");--> statement-breakpoint
CREATE INDEX "platform_policy_ack_user_idx" ON "platform_policy_acknowledgements" USING btree ("user_id","acknowledged_at");--> statement-breakpoint
CREATE UNIQUE INDEX "promotion_credit_source_idx" ON "promotion_credit_buckets" USING btree ("user_id","source","source_id");--> statement-breakpoint
CREATE INDEX "promotion_credit_user_expiry_idx" ON "promotion_credit_buckets" USING btree ("user_id","expires_at");--> statement-breakpoint
CREATE INDEX "promotion_credit_entry_user_time_idx" ON "promotion_credit_entries" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "promotion_credit_entry_order_idx" ON "promotion_credit_entries" USING btree ("promotion_order_id","created_at");--> statement-breakpoint
ALTER TABLE "promotion_events" ADD CONSTRAINT "promotion_events_viewer_id_users_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "promotion_events_viewer_eligible_time_idx" ON "promotion_events" USING btree ("viewer_id","eligible","created_at");--> statement-breakpoint
CREATE INDEX "promotion_orders_user_created_idx" ON "promotion_orders" USING btree ("created_by","created_at");--> statement-breakpoint
ALTER TABLE "identity_claims" DROP CONSTRAINT IF EXISTS "identity_claims_subject_check";--> statement-breakpoint
ALTER TABLE "verification_requests" DROP CONSTRAINT IF EXISTS "verification_requests_subject_check";--> statement-breakpoint
ALTER TABLE "identity_claims" ADD CONSTRAINT "identity_claims_subject_check" CHECK (("identity_claims"."user_id" is not null and "identity_claims"."organization_id" is null) or ("identity_claims"."user_id" is null and "identity_claims"."organization_id" is not null and "identity_claims"."type" = 'organization'));--> statement-breakpoint
ALTER TABLE "promotion_events" ADD CONSTRAINT "promotion_events_visibility_check" CHECK ("promotion_events"."visible_permille" >= 0 and "promotion_events"."visible_permille" <= 1000 and "promotion_events"."visible_ms" >= 0);--> statement-breakpoint
ALTER TABLE "promotion_orders" ADD CONSTRAINT "promotion_orders_counts_check" CHECK ("promotion_orders"."requested_impressions" >= 0 and "promotion_orders"."reserved_impressions" >= 0 and "promotion_orders"."delivered_impressions" >= 0 and "promotion_orders"."released_impressions" >= 0 and "promotion_orders"."reserved_impressions" <= "promotion_orders"."requested_impressions" and ("promotion_orders"."delivered_impressions" + "promotion_orders"."released_impressions") <= "promotion_orders"."reserved_impressions");--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_subject_check" CHECK ("verification_requests"."organization_id" is null or "verification_requests"."type" = 'organization');
