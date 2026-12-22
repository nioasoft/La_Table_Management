-- Reut's own layer on one amount of the P&L (account x month): a manual amount, "checked", a note.
-- Additive only. Safe to re-run.
CREATE TABLE IF NOT EXISTS "pnl_cell" (
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "account_key" text NOT NULL,
    "month" text NOT NULL,
    "manual_amount" numeric(14, 2),
    "checked" boolean DEFAULT false NOT NULL,
    "note" text,
    "ledger_amount" numeric(14, 2) NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "pnl_cell_pk" PRIMARY KEY ("company_id", "account_key", "month"),
    CONSTRAINT "pnl_cell_month_check" CHECK ("month" ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
