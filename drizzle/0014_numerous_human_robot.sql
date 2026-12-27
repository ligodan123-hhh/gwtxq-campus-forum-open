ALTER TYPE "public"."report_target_type" ADD VALUE 'organization';--> statement-breakpoint
ALTER TYPE "public"."report_target_type" ADD VALUE 'transaction';--> statement-breakpoint
CREATE TABLE "platform_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid NOT NULL,
	"capability" text NOT NULL,
	"action" text NOT NULL,
	"scope_type" text DEFAULT 'global' NOT NULL,
	"scope_id" text,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "staff_roles" ADD COLUMN "granted_by" uuid;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD COLUMN "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_audit_actor_created_idx" ON "platform_audit_logs" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "platform_audit_scope_created_idx" ON "platform_audit_logs" USING btree ("scope_type","scope_id","created_at");--> statement-breakpoint
CREATE INDEX "platform_audit_target_created_idx" ON "platform_audit_logs" USING btree ("target_type","target_id","created_at");--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_roles_active_idx" ON "staff_roles" USING btree ("user_id","revoked_at","expires_at");