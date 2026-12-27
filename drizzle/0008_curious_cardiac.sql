CREATE TABLE "capability_entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"source" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "circle_contribution_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"event_key" text NOT NULL,
	"type" text NOT NULL,
	"points" integer NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "circle_contribution_events_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE TABLE "circle_ownership_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transfer_id" uuid NOT NULL,
	"candidate_user_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "circle_ownership_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"from_owner_id" uuid NOT NULL,
	"accepted_by_id" uuid,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "capability_entitlements" ADD CONSTRAINT "capability_entitlements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_contribution_events" ADD CONSTRAINT "circle_contribution_events_circle_id_circles_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."circles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_contribution_events" ADD CONSTRAINT "circle_contribution_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_ownership_invitations" ADD CONSTRAINT "circle_ownership_invitations_transfer_id_circle_ownership_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "public"."circle_ownership_transfers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_ownership_invitations" ADD CONSTRAINT "circle_ownership_invitations_candidate_user_id_users_id_fk" FOREIGN KEY ("candidate_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_ownership_transfers" ADD CONSTRAINT "circle_ownership_transfers_circle_id_circles_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."circles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_ownership_transfers" ADD CONSTRAINT "circle_ownership_transfers_from_owner_id_users_id_fk" FOREIGN KEY ("from_owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_ownership_transfers" ADD CONSTRAINT "circle_ownership_transfers_accepted_by_id_users_id_fk" FOREIGN KEY ("accepted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "capability_entitlement_user_key_idx" ON "capability_entitlements" USING btree ("user_id","key","status");--> statement-breakpoint
CREATE INDEX "circle_contribution_user_created_idx" ON "circle_contribution_events" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "circle_contribution_circle_created_idx" ON "circle_contribution_events" USING btree ("circle_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "circle_transfer_candidate_idx" ON "circle_ownership_invitations" USING btree ("transfer_id","candidate_user_id");--> statement-breakpoint
CREATE INDEX "circle_invitation_candidate_status_idx" ON "circle_ownership_invitations" USING btree ("candidate_user_id","status");--> statement-breakpoint
CREATE INDEX "circle_transfer_circle_status_idx" ON "circle_ownership_transfers" USING btree ("circle_id","status");--> statement-breakpoint
UPDATE "circles" SET "visibility" = 'public', "updated_at" = now() WHERE "official" = false AND "visibility" <> 'public';--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_circle_group_idx" ON "conversations" USING btree ("circle_id");
