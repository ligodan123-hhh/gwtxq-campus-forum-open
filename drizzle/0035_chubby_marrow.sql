ALTER TABLE "platform_announcements" ADD COLUMN "placement" text[] DEFAULT '{global_banner}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_announcements" ADD COLUMN "cta_label" text;--> statement-breakpoint
ALTER TABLE "platform_announcements" ADD COLUMN "cta_path" text;--> statement-breakpoint
ALTER TABLE "platform_announcements" ADD COLUMN "dismissible" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_announcements" ADD COLUMN "require_ack" boolean DEFAULT false NOT NULL;