-- How much of the revenue a section may take in one company (0.31 = 31%). Above it the report marks the section.
-- Safe to re-run: a target already set is never overwritten.
CREATE TABLE IF NOT EXISTS "pnl_section_target" (
    "company_id" text NOT NULL REFERENCES "hashavshevet_company"("id") ON DELETE CASCADE,
    "section_id" text NOT NULL REFERENCES "pnl_section"("id") ON DELETE CASCADE,
    "max_share" numeric(5, 4) NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    CONSTRAINT "pnl_section_target_pk" PRIMARY KEY ("company_id", "section_id"),
    CONSTRAINT "pnl_section_target_share_check" CHECK ("max_share" > 0 AND "max_share" <= 1)
);
--> statement-breakpoint
-- Starting targets per brand. They are edited on the settings screen.
INSERT INTO "pnl_section_target" ("company_id", "section_id", "max_share")
SELECT c."id", t."section_id", t."max_share"
FROM "hashavshevet_company" c
JOIN (VALUES
    ('ויני %', 'food', 0.31), ('ויני %', 'labor', 0.28),
    ('קינג קונג %', 'food', 0.29), ('קינג קונג %', 'labor', 0.26),
    ('קסטרא טומאיי%', 'food', 0.29), ('קסטרא טומאיי%', 'labor', 0.24)
) AS t("name_pattern", "section_id", "max_share") ON c."name_he" LIKE t."name_pattern"
WHERE c."pnl_enabled"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- The report opens with every section folded.
UPDATE "pnl_section" SET "default_open" = false WHERE "default_open";
