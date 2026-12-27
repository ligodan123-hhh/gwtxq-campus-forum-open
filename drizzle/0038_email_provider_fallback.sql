ALTER TABLE "email_deliveries" ADD COLUMN "provider_attempts" text;--> statement-breakpoint
ALTER TABLE "email_deliveries" ADD COLUMN "fallback_reason" text;