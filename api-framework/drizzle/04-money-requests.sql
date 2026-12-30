CREATE TYPE "public"."request_status" AS ENUM('REQUESTED', 'VERIFIED', 'PREPARED', 'SENT', 'RECEIVED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "money_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"status" "request_status" DEFAULT 'REQUESTED' NOT NULL,
	"offer" text,
	"interest" integer DEFAULT 0 NOT NULL,
	"admin_note" text,
	"send_details" text,
	"repay_by" date,
	"history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "money_requests" ADD CONSTRAINT "money_requests_user_id_subscribers_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."subscribers"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "money_requests_status_idx" ON "money_requests" USING btree ("status","created_at");