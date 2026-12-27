CREATE TABLE "staff_case_conversation_access_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grant_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"staff_account_id" uuid NOT NULL,
	"action" text NOT NULL,
	"cursor" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_case_conversation_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"staff_account_id" uuid NOT NULL,
	"staff_session_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_case_conversation_grants_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "staff_case_conversation_access_logs" ADD CONSTRAINT "staff_case_conversation_access_logs_grant_id_staff_case_conversation_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."staff_case_conversation_grants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_case_conversation_access_logs" ADD CONSTRAINT "staff_case_conversation_access_logs_case_id_moderation_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."moderation_cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_case_conversation_access_logs" ADD CONSTRAINT "staff_case_conversation_access_logs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_case_conversation_access_logs" ADD CONSTRAINT "staff_case_conversation_access_logs_staff_account_id_staff_accounts_id_fk" FOREIGN KEY ("staff_account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_case_conversation_grants" ADD CONSTRAINT "staff_case_conversation_grants_case_id_moderation_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."moderation_cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_case_conversation_grants" ADD CONSTRAINT "staff_case_conversation_grants_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_case_conversation_grants" ADD CONSTRAINT "staff_case_conversation_grants_staff_account_id_staff_accounts_id_fk" FOREIGN KEY ("staff_account_id") REFERENCES "public"."staff_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_case_conversation_log_case_created_idx" ON "staff_case_conversation_access_logs" USING btree ("case_id","created_at");--> statement-breakpoint
CREATE INDEX "staff_case_conversation_log_staff_created_idx" ON "staff_case_conversation_access_logs" USING btree ("staff_account_id","created_at");--> statement-breakpoint
CREATE INDEX "staff_case_conversation_grant_scope_idx" ON "staff_case_conversation_grants" USING btree ("case_id","conversation_id","staff_account_id","staff_session_id","expires_at");