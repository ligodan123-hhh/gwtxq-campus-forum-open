CREATE TABLE "platform_runtime_settings" (
	"id" text PRIMARY KEY DEFAULT 'global' NOT NULL,
	"mode" text DEFAULT 'normal' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"announcement" text DEFAULT '' NOT NULL,
	"expected_recovery_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"last_idempotency_key" text,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_runtime_settings" ADD CONSTRAINT "platform_runtime_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;