CREATE TABLE "account_designations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"granted_by_staff_id" uuid,
	"withdrawn_by_staff_id" uuid,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"circle_id" uuid,
	"slot" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"created_by_staff_id" uuid,
	"withdrawn_by_staff_id" uuid,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "distribution_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"boost_cap" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"granted_by_staff_id" uuid,
	"withdrawn_by_staff_id" uuid,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "badge_definitions" ADD COLUMN "style_preset" text;--> statement-breakpoint
ALTER TABLE "account_designations" ADD CONSTRAINT "account_designations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_designations" ADD CONSTRAINT "account_designations_granted_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("granted_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_designations" ADD CONSTRAINT "account_designations_withdrawn_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("withdrawn_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_operations" ADD CONSTRAINT "content_operations_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_operations" ADD CONSTRAINT "content_operations_circle_id_circles_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."circles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_operations" ADD CONSTRAINT "content_operations_created_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("created_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_operations" ADD CONSTRAINT "content_operations_withdrawn_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("withdrawn_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distribution_grants" ADD CONSTRAINT "distribution_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distribution_grants" ADD CONSTRAINT "distribution_grants_granted_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("granted_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "distribution_grants" ADD CONSTRAINT "distribution_grants_withdrawn_by_staff_id_staff_accounts_id_fk" FOREIGN KEY ("withdrawn_by_staff_id") REFERENCES "public"."staff_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_designation_user_idx" ON "account_designations" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "account_designation_type_idx" ON "account_designations" USING btree ("type","status");--> statement-breakpoint
CREATE UNIQUE INDEX "content_ops_slot_post_uidx" ON "content_operations" USING btree ("slot","post_id","circle_id");--> statement-breakpoint
CREATE INDEX "content_ops_slot_status_idx" ON "content_operations" USING btree ("slot","status");--> statement-breakpoint
CREATE INDEX "content_ops_circle_idx" ON "content_operations" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "content_ops_post_idx" ON "content_operations" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "distribution_grant_user_idx" ON "distribution_grants" USING btree ("user_id","status");