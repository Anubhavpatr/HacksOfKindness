CREATE TABLE "relay"."approved_handover" (
	"transfer_id" uuid PRIMARY KEY NOT NULL,
	"handover" jsonb NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "approved_handover_object_check" CHECK (jsonb_typeof("relay"."approved_handover"."handover") = 'object')
);
--> statement-breakpoint
CREATE TABLE "relay"."transfer_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transfer_id" uuid NOT NULL,
	"type" text NOT NULL,
	"role" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transfer_events_type_check" CHECK ("relay"."transfer_events"."type" IN ('approved', 'task_accepted', 'task_declined', 'ready')),
	CONSTRAINT "transfer_events_role_check" CHECK (("relay"."transfer_events"."type" IN ('approved', 'ready') AND "relay"."transfer_events"."role" IS NULL) OR ("relay"."transfer_events"."type" IN ('task_accepted', 'task_declined') AND "relay"."transfer_events"."role" IS NOT NULL AND "relay"."transfer_events"."role" IN ('specialist', 'transport', 'nursing')))
);
--> statement-breakpoint
CREATE TABLE "relay"."transfer_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transfer_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "transfer_tasks_role_check" CHECK ("relay"."transfer_tasks"."role" IN ('specialist', 'transport', 'nursing')),
	CONSTRAINT "transfer_tasks_status_check" CHECK ("relay"."transfer_tasks"."status" IN ('pending', 'accepted', 'declined')),
	CONSTRAINT "transfer_tasks_response_check" CHECK (("relay"."transfer_tasks"."status" = 'pending' AND "relay"."transfer_tasks"."responded_at" IS NULL) OR ("relay"."transfer_tasks"."status" IN ('accepted', 'declined') AND "relay"."transfer_tasks"."responded_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "relay"."approved_handover" ADD CONSTRAINT "approved_handover_transfer_id_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "relay"."transfers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relay"."transfer_events" ADD CONSTRAINT "transfer_events_transfer_id_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "relay"."transfers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relay"."transfer_tasks" ADD CONSTRAINT "transfer_tasks_transfer_id_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "relay"."transfers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transfer_events_timeline_idx" ON "relay"."transfer_events" USING btree ("transfer_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "transfer_events_transition_unique" ON "relay"."transfer_events" USING btree ("transfer_id","type") WHERE "relay"."transfer_events"."role" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "transfer_events_decision_unique" ON "relay"."transfer_events" USING btree ("transfer_id","role") WHERE "relay"."transfer_events"."role" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "transfer_tasks_transfer_role_unique" ON "relay"."transfer_tasks" USING btree ("transfer_id","role");