-- A lease's terms per restaurant: what its rent account should come to from a month on, until the next rule.
-- Starts empty, and an empty table changes nothing in the report. Reut enters the terms on the settings screen.
CREATE TABLE IF NOT EXISTS "pnl_rent_rule" (
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "account_key" text NOT NULL,
    "from_month" text NOT NULL,
    "parts" jsonb NOT NULL,
    "fill_missing" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "pnl_rent_rule_pk" PRIMARY KEY ("company_id", "account_key", "from_month"),
    CONSTRAINT "pnl_rent_rule_month_check" CHECK ("from_month" ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
