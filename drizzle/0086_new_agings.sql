-- Agings of customers (sort code 100), suppliers (200) and intercompany (250) accounts.
-- New tables only: nothing that exists today is altered. Every switch starts off. Safe to re-run.
CREATE TABLE IF NOT EXISTS "aging_company" (
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "kind" text NOT NULL,
    "sort_code" integer NOT NULL,
    "sending_enabled" boolean DEFAULT false NOT NULL,
    "report_email" text,
    "synced_at" timestamp,
    "sync_error" text,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "aging_company_pk" PRIMARY KEY ("company_id", "kind"),
    CONSTRAINT "aging_company_kind_check" CHECK ("kind" IN ('customers', 'suppliers', 'intercompany'))
);
--> statement-breakpoint
INSERT INTO "aging_company" ("company_id", "kind", "sort_code")
SELECT c."id", k."kind", k."sort_code"
FROM "hashavshevet_company" c
CROSS JOIN (VALUES ('customers', 100), ('suppliers', 200), ('intercompany', 250)) AS k("kind", "sort_code")
ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "aging_balance" (
    "id" text PRIMARY KEY NOT NULL,
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "kind" text NOT NULL,
    "account_key" text NOT NULL,
    "account_name" text NOT NULL,
    "open_amount" numeric(14, 2) NOT NULL,
    "oldest_open_date" date NOT NULL,
    "oldest_reference" text,
    "recent_credits" jsonb,
    "synced_at" timestamp NOT NULL,
    CONSTRAINT "aging_balance_kind_check" CHECK ("kind" IN ('customers', 'suppliers', 'intercompany'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_aging_balance_account" ON "aging_balance" ("kind", "company_id", "account_key");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "aging_account_setting" (
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "kind" text NOT NULL,
    "account_key" text NOT NULL,
    "client_id" text REFERENCES "client"("id") ON DELETE SET NULL,
    "counter_company_id" text REFERENCES "hashavshevet_company"("id") ON DELETE SET NULL,
    "email" text,
    "terms_days" integer,
    "paused" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "aging_account_setting_pk" PRIMARY KEY ("kind", "company_id", "account_key"),
    CONSTRAINT "aging_account_setting_kind_check" CHECK ("kind" IN ('customers', 'suppliers', 'intercompany')),
    CONSTRAINT "aging_account_setting_terms_check" CHECK ("terms_days" IS NULL OR "terms_days" BETWEEN 0 AND 180)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "aging_client_setting" (
    "client_id" text PRIMARY KEY NOT NULL REFERENCES "client"("id") ON DELETE CASCADE,
    "payment_email" text,
    "terms_days" integer,
    "paused" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "aging_client_setting_terms_check" CHECK ("terms_days" IS NULL OR "terms_days" BETWEEN 0 AND 180)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "aging_report_setting" (
    "kind" text PRIMARY KEY NOT NULL,
    "sending_enabled" boolean DEFAULT false NOT NULL,
    "report_to" text,
    "report_cc" text,
    "month_day" integer DEFAULT 20 NOT NULL,
    "supplier_rule" text DEFAULT 'previous_month' NOT NULL,
    "supplier_payment_day" integer DEFAULT 5 NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "aging_report_setting_kind_check" CHECK ("kind" IN ('suppliers', 'intercompany')),
    CONSTRAINT "aging_report_setting_month_day_check" CHECK ("month_day" BETWEEN 1 AND 28),
    CONSTRAINT "aging_report_setting_rule_check" CHECK ("supplier_rule" IN ('after_payment_day', 'previous_month')),
    CONSTRAINT "aging_report_setting_day_check" CHECK ("supplier_payment_day" BETWEEN 1 AND 28)
);
--> statement-breakpoint
INSERT INTO "aging_report_setting" ("kind", "month_day") VALUES ('suppliers', 20), ('intercompany', 17) ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "aging_reminder_log" (
    "id" text PRIMARY KEY NOT NULL,
    "party_key" text NOT NULL,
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
CREATE UNIQUE INDEX IF NOT EXISTS "uq_aging_reminder_log_party_day" ON "aging_reminder_log" ("party_key", "sent_on");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "aging_report_log" (
    "id" text PRIMARY KEY NOT NULL,
    "kind" text NOT NULL,
    "scope" text NOT NULL,
    "sent_on" date NOT NULL,
    "status" text NOT NULL,
    "to_email" text NOT NULL,
    "item_count" integer NOT NULL,
    "error" text,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_aging_report_log_scope_day" ON "aging_report_log" ("kind", "scope", "sent_on");
