-- The restaurants a view-only user may see. No row = nothing.
CREATE TABLE IF NOT EXISTS "user_company_access" (
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
  "granted_at" timestamp DEFAULT now() NOT NULL,
  "granted_by" text REFERENCES "user"("id") ON DELETE SET NULL,
  CONSTRAINT "user_company_access_pk" PRIMARY KEY ("user_id", "company_id")
);
--> statement-breakpoint
-- A month Reut approved for viewing: the report and its movements as they were at that moment.
-- The current one is the highest version; "withdrawn_at" hides the month again.
CREATE TABLE IF NOT EXISTS "pnl_publication" (
  "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
  "month" text NOT NULL,
  "version" integer NOT NULL,
  "report" jsonb NOT NULL,
  "movements" jsonb NOT NULL,
  "published_at" timestamp DEFAULT now() NOT NULL,
  "published_by" text REFERENCES "user"("id") ON DELETE SET NULL,
  "withdrawn_at" timestamp,
  CONSTRAINT "pnl_publication_pk" PRIMARY KEY ("company_id", "month", "version"),
  CONSTRAINT "pnl_publication_month_check" CHECK ("month" ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
