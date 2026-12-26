-- What 0.9 keeps: the plans an event's guests have yet to hear were changed, what each email to a guest is and to whom, the mail the worker gave
-- up on, whether
-- a photo's full-size file is stored, and the email the morning after. The upgrade sends nobody mail
-- their host did not ask for, so that email is off for every event that already exists, as the
-- reminders were (0027). An instance nobody has signed up on yet is new, and starts by keeping
-- events until someone deletes them (ADR-0010); one in use keeps the period it has.
ALTER TABLE "event" ADD COLUMN "earlier_plans" jsonb;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "follow_up_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE "event" SET "follow_up_enabled" = false;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "follow_up_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mail_outbox" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "mail_outbox" ADD COLUMN "mail_token" text;--> statement-breakpoint
ALTER TABLE "mail_outbox" ADD COLUMN "failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "photo" ADD COLUMN "full_size" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "instance_settings" SET "retention_days" = NULL WHERE NOT EXISTS (SELECT 1 FROM "user");