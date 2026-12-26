CREATE TABLE "bring_claim" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"item_id" uuid NOT NULL,
	"rsvp_id" uuid NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bring_claim_once" UNIQUE("item_id","rsvp_id"),
	CONSTRAINT "bring_claim_count" CHECK ("bring_claim"."count" > 0)
);
--> statement-breakpoint
CREATE TABLE "bring_item" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"wanted" integer DEFAULT 1 NOT NULL,
	"position" integer NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "bring_item_wanted" CHECK ("bring_item"."wanted" between 1 and 99)
);
--> statement-breakpoint
ALTER TABLE "bring_claim" ADD CONSTRAINT "bring_claim_item_id_bring_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."bring_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bring_claim" ADD CONSTRAINT "bring_claim_rsvp_id_rsvp_id_fk" FOREIGN KEY ("rsvp_id") REFERENCES "public"."rsvp"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bring_item" ADD CONSTRAINT "bring_item_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bring_claim_rsvp_id_idx" ON "bring_claim" USING btree ("rsvp_id");--> statement-breakpoint
CREATE INDEX "bring_item_event_id_idx" ON "bring_item" USING btree ("event_id");