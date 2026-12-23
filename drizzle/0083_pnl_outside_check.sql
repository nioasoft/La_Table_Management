-- Food and labor are also checked in software this system is not connected to. A row = Reut did it for that month.
CREATE TABLE IF NOT EXISTS "pnl_outside_check" (
  "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
  "section_id" text NOT NULL REFERENCES "pnl_section"("id") ON DELETE CASCADE,
  "month" text NOT NULL,
  "checked_at" timestamp DEFAULT now() NOT NULL,
  "checked_by" text REFERENCES "user"("id") ON DELETE SET NULL,
  CONSTRAINT "pnl_outside_check_pk" PRIMARY KEY ("company_id", "section_id", "month"),
  CONSTRAINT "pnl_outside_check_month_check" CHECK ("month" ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
