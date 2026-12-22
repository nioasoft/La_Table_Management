-- "Not OK": Reut looked at a flagged amount and it does need handling. The opposite of "checked".
ALTER TABLE "pnl_cell" ADD COLUMN IF NOT EXISTS "problem" boolean DEFAULT false NOT NULL;
