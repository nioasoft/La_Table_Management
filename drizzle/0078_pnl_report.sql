-- Monthly P&L report per franchisee company, mirrored from Hashavshevet's ledger
-- (H-Connect `reports` plugin). Additive only. Safe to re-run.
ALTER TABLE "hashavshevet_company" ADD COLUMN IF NOT EXISTS "pnl_enabled" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- The seven restaurant companies; `reports` access verified in all of them on 2026-12-16.
UPDATE "hashavshevet_company" SET "pnl_enabled" = true WHERE "file_name" IN (
    'SHEPUDAYAROE', 'fatvini_2021', 'viniregba', 'kingkong_2021', 'kingkong_2021_2022', 'kingkong_hadera_2024', 'kingkong_hadera_2024_2026'
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pnl_section" (
    "id" text PRIMARY KEY NOT NULL,
    "name_he" text NOT NULL,
    "kind" text NOT NULL,
    "position" integer NOT NULL,
    "default_open" boolean DEFAULT false NOT NULL,
    CONSTRAINT "pnl_section_kind_check" CHECK ("kind" IN ('revenue', 'cost', 'expense', 'finance'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pnl_sort_code_map" (
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "sort_code" integer NOT NULL,
    "section_id" text NOT NULL REFERENCES "pnl_section"("id") ON DELETE RESTRICT,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "pnl_sort_code_map_pk" PRIMARY KEY ("company_id", "sort_code")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pnl_account" (
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "account_key" text NOT NULL,
    "name" text NOT NULL,
    "sort_code" integer,
    "first_seen_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    CONSTRAINT "pnl_account_pk" PRIMARY KEY ("company_id", "account_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pnl_refresh" (
    "id" text PRIMARY KEY NOT NULL,
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "status" text NOT NULL,
    "started_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "started_at" timestamp DEFAULT now() NOT NULL,
    "finished_at" timestamp,
    "years" jsonb,
    "movement_count" integer,
    "account_count" integer,
    "summary" jsonb,
    "error" text,
    CONSTRAINT "pnl_refresh_status_check" CHECK ("status" IN ('running', 'ok', 'failed'))
);
--> statement-breakpoint
-- The refresh lock: at most one running refresh per company.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_pnl_refresh_running" ON "pnl_refresh" ("company_id") WHERE "status" = 'running';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_pnl_refresh_company_started" ON "pnl_refresh" ("company_id", "started_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pnl_movement" (
    "id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "refresh_id" text NOT NULL REFERENCES "pnl_refresh"("id") ON DELETE CASCADE,
    "account_key" text NOT NULL,
    "month" text NOT NULL,
    "value_date" date NOT NULL,
    "doc_date" date NOT NULL,
    "doc_type" text,
    "reference1" text,
    "reference2" text,
    "details" text,
    "amount" numeric(14, 2) NOT NULL,
    CONSTRAINT "pnl_movement_month_check" CHECK ("month" ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_pnl_movement_company_month" ON "pnl_movement" ("company_id", "month");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_pnl_movement_company_account_month" ON "pnl_movement" ("company_id", "account_key", "month");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pnl_account_setting" (
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "account_key" text NOT NULL,
    "display_name" text,
    "section_id" text REFERENCES "pnl_section"("id") ON DELETE RESTRICT,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "pnl_account_setting_pk" PRIMARY KEY ("company_id", "account_key")
);
--> statement-breakpoint
INSERT INTO "pnl_section" ("id", "name_he", "kind", "position", "default_open") VALUES
    ('revenue', 'הכנסות', 'revenue', 10, true),
    ('food', 'עלות מזון', 'cost', 20, false),
    ('labor', 'עלות מעביד', 'cost', 30, false),
    ('rent', 'שכירות, דמי ניהול ותמלוגים', 'expense', 40, true),
    ('maintenance', 'אחזקה ואנרגיה', 'expense', 50, true),
    ('general', 'הנהלה וכלליות', 'expense', 60, false),
    ('card_fees', 'עמלות', 'expense', 70, false),
    ('finance', 'מימון ואחר', 'finance', 80, false)
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
-- Starting map, from the sort codes each company used in 2025-2026. Reut edits it on the settings
-- screen, so a re-run never overwrites a row. The same code can differ between companies (741).
INSERT INTO "pnl_sort_code_map" ("company_id", "sort_code", "section_id")
SELECT c."id", m."sort_code", m."section_id"
FROM "hashavshevet_company" c
JOIN (
    SELECT NULL::text AS "file_name", s."sort_code", s."section_id" FROM (VALUES
        (700, 'revenue'), (710, 'food'), (711, 'food'),
        (720, 'labor'), (721, 'labor'), (722, 'labor'), (723, 'labor'), (724, 'labor'),
        (725, 'labor'), (726, 'labor'), (727, 'labor'), (728, 'labor'), (729, 'labor'),
        (735, 'maintenance'), (740, 'general'),
        (800, 'finance'), (900, 'finance'), (999, 'finance')
    ) AS s("sort_code", "section_id")
    UNION ALL
    SELECT * FROM (VALUES
        ('SHEPUDAYAROE', 730, 'rent'), ('SHEPUDAYAROE', 741, 'rent'), ('SHEPUDAYAROE', 745, 'rent'),
        ('SHEPUDAYAROE', 731, 'general'), ('SHEPUDAYAROE', 732, 'general'), ('SHEPUDAYAROE', 738, 'general'),
        ('SHEPUDAYAROE', 761, 'card_fees'),
        ('fatvini_2021', 730, 'rent'), ('fatvini_2021', 732, 'general'), ('fatvini_2021', 760, 'card_fees'),
        ('viniregba', 736, 'rent'), ('viniregba', 737, 'rent'),
        ('viniregba', 731, 'general'), ('viniregba', 738, 'general'), ('viniregba', 741, 'card_fees'),
        ('kingkong_2021', 730, 'rent'), ('kingkong_2021', 760, 'card_fees'),
        ('kingkong_2021_2022', 730, 'rent'), ('kingkong_2021_2022', 760, 'card_fees'),
        ('kingkong_hadera_2024', 730, 'rent'), ('kingkong_hadera_2024', 760, 'card_fees'),
        ('kingkong_hadera_2024_2026', 730, 'rent'), ('kingkong_hadera_2024_2026', 760, 'card_fees')
    ) AS own("file_name", "sort_code", "section_id")
) m ON m."file_name" IS NULL OR m."file_name" = c."file_name"
WHERE c."pnl_enabled"
ON CONFLICT ("company_id", "sort_code") DO NOTHING;
