ALTER TABLE "relay"."transfers" ADD COLUMN "sending_facility" text;--> statement-breakpoint
ALTER TABLE "relay"."transfers" ADD COLUMN "receiving_facility" text;--> statement-breakpoint
ALTER TABLE "relay"."transfers" ADD COLUMN "raw_handover" text;--> statement-breakpoint
CREATE INDEX "transfers_status_updated_idx" ON "relay"."transfers" USING btree ("status","updated_at" DESC NULLS LAST,"id" DESC NULLS LAST);