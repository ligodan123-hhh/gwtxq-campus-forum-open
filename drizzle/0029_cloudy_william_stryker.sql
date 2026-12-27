CREATE TABLE "email_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purpose" text NOT NULL,
	"provider" text NOT NULL,
	"recipient_domain" text NOT NULL,
	"recipient_masked" text NOT NULL,
	"recipient_hash" text NOT NULL,
	"idempotency_key_hash" text NOT NULL,
	"provider_message_id" text,
	"status" text DEFAULT 'requested' NOT NULL,
	"failure_reason" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"last_event_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_delivery_events" (
	"provider_event_id" text PRIMARY KEY NOT NULL,
	"delivery_id" uuid,
	"provider_message_id" text NOT NULL,
	"event_type" text NOT NULL,
	"reason" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_delivery_events" ADD CONSTRAINT "email_delivery_events_delivery_id_email_deliveries_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."email_deliveries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_deliveries_idempotency_idx" ON "email_deliveries" USING btree ("idempotency_key_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "email_deliveries_provider_message_idx" ON "email_deliveries" USING btree ("provider_message_id") WHERE "email_deliveries"."provider_message_id" is not null;--> statement-breakpoint
CREATE INDEX "email_deliveries_recipient_created_idx" ON "email_deliveries" USING btree ("recipient_hash","created_at");--> statement-breakpoint
CREATE INDEX "email_deliveries_status_created_idx" ON "email_deliveries" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "email_delivery_events_message_idx" ON "email_delivery_events" USING btree ("provider_message_id","occurred_at");--> statement-breakpoint
CREATE INDEX "email_delivery_events_delivery_idx" ON "email_delivery_events" USING btree ("delivery_id","occurred_at");