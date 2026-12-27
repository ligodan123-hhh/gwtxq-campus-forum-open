CREATE TABLE "comment_submission_requests" (
	"author_id" uuid NOT NULL,
	"key_hash" text NOT NULL,
	"fingerprint" text NOT NULL,
	"post_id" uuid NOT NULL,
	"comment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comment_submission_requests_author_id_key_hash_pk" PRIMARY KEY("author_id","key_hash")
);
--> statement-breakpoint
ALTER TABLE "comment_submission_requests" ADD CONSTRAINT "comment_submission_requests_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment_submission_requests" ADD CONSTRAINT "comment_submission_requests_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE set null ON UPDATE no action;