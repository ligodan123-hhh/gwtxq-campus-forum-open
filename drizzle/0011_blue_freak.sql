CREATE TABLE "workflow_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workflow_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"from_stage" text,
	"to_stage" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_events_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
DROP INDEX "workflow_entity_participant_idx";--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "context_type" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "context_id" uuid;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD COLUMN "stage" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD COLUMN "due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD COLUMN "cancelled_by_id" uuid;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD COLUMN "cancel_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE "workflow_records"
SET
	"stage" = CASE
		WHEN "status" = 'completed' THEN 'completed'
		WHEN "status" = 'cancelled' THEN 'cancelled'
		WHEN "entity_type" = 'market' AND "status" = 'awaiting_confirmation' THEN 'handoff_pending'
		WHEN "entity_type" = 'market' AND "status" = 'active' THEN 'reserved'
		WHEN "entity_type" = 'errand' AND "status" = 'awaiting_confirmation' THEN 'completion_submitted'
		WHEN "entity_type" = 'errand' AND "status" = 'active' THEN 'accepted'
		WHEN "entity_type" = 'skills' AND "status" = 'awaiting_confirmation' THEN 'completion_submitted'
		WHEN "entity_type" = 'skills' AND "status" = 'active' THEN 'scheduled'
		WHEN "entity_type" = 'buddy' AND "status" = 'awaiting_confirmation' THEN 'confirmation_pending'
		WHEN "entity_type" = 'buddy' AND "status" = 'active' THEN 'joined'
		WHEN "entity_type" = 'lost' AND "status" = 'awaiting_confirmation' THEN 'handoff_pending'
		WHEN "entity_type" = 'lost' AND "status" = 'active' THEN 'accepted'
		ELSE 'legacy'
	END,
	"completed_at" = CASE WHEN "status" = 'completed' THEN "updated_at" ELSE NULL END,
	"cancelled_at" = CASE WHEN "status" = 'cancelled' THEN "updated_at" ELSE NULL END,
	"payload" = CASE
		WHEN "entity_type" = 'lost' AND NOT ("payload" ? 'lostKind')
			THEN "payload" || '{"lostKind":"claim"}'::jsonb
		ELSE "payload"
	END;--> statement-breakpoint
ALTER TABLE "workflow_events" ADD CONSTRAINT "workflow_events_workflow_id_workflow_records_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflow_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_events" ADD CONSTRAINT "workflow_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workflow_events_workflow_created_idx" ON "workflow_events" USING btree ("workflow_id","created_at");--> statement-breakpoint
CREATE INDEX "workflow_events_actor_created_idx" ON "workflow_events" USING btree ("actor_id","created_at");--> statement-breakpoint
ALTER TABLE "workflow_records" ADD CONSTRAINT "workflow_records_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_records" ADD CONSTRAINT "workflow_records_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_context_idx" ON "conversations" USING btree ("context_type","context_id") WHERE "conversations"."context_type" is not null and "conversations"."context_id" is not null;--> statement-breakpoint
CREATE INDEX "workflow_entity_status_idx" ON "workflow_records" USING btree ("entity_type","entity_id","status");--> statement-breakpoint
CREATE INDEX "workflow_conversation_idx" ON "workflow_records" USING btree ("conversation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_active_entity_participant_idx" ON "workflow_records" USING btree ("entity_type","entity_id","participant_id") WHERE "workflow_records"."status" in ('pending', 'active', 'awaiting_confirmation');
