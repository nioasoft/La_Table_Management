-- The other side of a ledger movement (חשבון נגדי). Hashavshevet leaves it blank on compound entries.
ALTER TABLE "pnl_movement" ADD COLUMN IF NOT EXISTS "counter_key" text;
--> statement-breakpoint
ALTER TABLE "pnl_movement" ADD COLUMN IF NOT EXISTS "counter_name" text;
