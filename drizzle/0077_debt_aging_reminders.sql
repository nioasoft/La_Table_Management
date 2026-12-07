-- Supplier debt aging (Hashavshevet `reports` plugin) and payment reminders.
-- Additive only. Safe to re-run.
ALTER TABLE "supplier" ADD COLUMN IF NOT EXISTS "payment_email" text;
--> statement-breakpoint
ALTER TABLE "supplier" ADD COLUMN IF NOT EXISTS "debt_reminders_paused" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "supplier" ADD COLUMN IF NOT EXISTS "payment_day_of_month" integer;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "supplier" ADD CONSTRAINT "supplier_payment_day_of_month_check"
        CHECK ("payment_day_of_month" IS NULL OR "payment_day_of_month" BETWEEN 1 AND 31);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
ALTER TABLE "hashavshevet_company" ADD COLUMN IF NOT EXISTS "debt_reminders_enabled" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "hashavshevet_company" ADD COLUMN IF NOT EXISTS "debt_synced_at" timestamp;
--> statement-breakpoint
ALTER TABLE "hashavshevet_company" ADD COLUMN IF NOT EXISTS "debt_sync_error" text;
--> statement-breakpoint
ALTER TABLE "hashavshevet_company" ADD COLUMN IF NOT EXISTS "debt_sort_code" integer;
--> statement-breakpoint
-- The three brand companies bill supplier commissions; sort code 102 verified in all three on 2026-12-06.
UPDATE "hashavshevet_company" SET "debt_sort_code" = 102 WHERE "file_name" IN ('smminna', 'fv', 'smminna_2024') AND "debt_sort_code" IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hashavshevet_report" (
    "id" text PRIMARY KEY NOT NULL,
    "code" text NOT NULL,
    "name_he" text NOT NULL,
    "encrypt_report_data" text NOT NULL,
    "params_data" jsonb NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "hashavshevet_report_code_unique" UNIQUE ("code")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_open_debt" (
    "id" text PRIMARY KEY NOT NULL,
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "supplier_id" text NOT NULL REFERENCES "supplier"("id") ON DELETE CASCADE,
    "account_key" text NOT NULL,
    "open_amount" numeric(14, 2) NOT NULL,
    "oldest_open_date" date NOT NULL,
    "oldest_reference" text,
    "synced_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_supplier_open_debt_company_supplier" ON "supplier_open_debt" ("company_id", "supplier_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_supplier_open_debt_supplier" ON "supplier_open_debt" ("supplier_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "debt_reminder_log" (
    "id" text PRIMARY KEY NOT NULL,
    "supplier_id" text NOT NULL REFERENCES "supplier"("id") ON DELETE CASCADE,
    "sent_on" date NOT NULL,
    "status" text NOT NULL,
    "to_email" text NOT NULL,
    "total_amount" numeric(14, 2) NOT NULL,
    "oldest_open_date" date NOT NULL,
    "due_date" date NOT NULL,
    "details" jsonb,
    "error" text,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_debt_reminder_log_supplier_day" ON "debt_reminder_log" ("supplier_id", "sent_on");
