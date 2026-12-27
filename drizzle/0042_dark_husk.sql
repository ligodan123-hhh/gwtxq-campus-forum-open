CREATE TABLE "content_reconciliation_jobs" (
	"kind" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"revision" uuid NOT NULL,
	"claim_token" uuid,
	"claim_until" timestamp with time zone,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "content_reconciliation_jobs_kind_subject_id_pk" PRIMARY KEY("kind","subject_id")
);
--> statement-breakpoint
CREATE INDEX "content_reconciliation_due_idx" ON "content_reconciliation_jobs" USING btree ("next_attempt_at","created_at");