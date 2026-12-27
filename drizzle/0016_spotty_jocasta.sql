CREATE TABLE "mission_definitions" (
	"code" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"cadence" text DEFAULT 'one_time' NOT NULL,
	"metric_type" text NOT NULL,
	"target" integer DEFAULT 1 NOT NULL,
	"reward_key" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reward_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"reward_key" text NOT NULL,
	"source_type" text NOT NULL,
	"source_id" text NOT NULL,
	"event_key" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "reward_grants_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE TABLE "user_mission_progress" (
	"user_id" uuid NOT NULL,
	"mission_code" text NOT NULL,
	"period_key" text NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"target" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"completed_at" timestamp with time zone,
	"last_event_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_mission_progress_user_id_mission_code_period_key_pk" PRIMARY KEY("user_id","mission_code","period_key")
);
--> statement-breakpoint
ALTER TABLE "reward_grants" ADD CONSTRAINT "reward_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_mission_progress" ADD CONSTRAINT "user_mission_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_mission_progress" ADD CONSTRAINT "user_mission_progress_mission_code_mission_definitions_code_fk" FOREIGN KEY ("mission_code") REFERENCES "public"."mission_definitions"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reward_grants_user_status_idx" ON "reward_grants" USING btree ("user_id","status","granted_at");--> statement-breakpoint
CREATE INDEX "mission_progress_user_status_idx" ON "user_mission_progress" USING btree ("user_id","status","updated_at");