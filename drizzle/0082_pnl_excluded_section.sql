-- "Not in the report": an account that is not operational leaves the P&L, its totals and its percentages.
-- Its movements are still pulled and stored. Safe to re-run.
ALTER TABLE "pnl_section" DROP CONSTRAINT IF EXISTS "pnl_section_kind_check";
--> statement-breakpoint
ALTER TABLE "pnl_section" ADD CONSTRAINT "pnl_section_kind_check" CHECK ("kind" IN ('revenue', 'cost', 'expense', 'finance', 'excluded'));
--> statement-breakpoint
INSERT INTO "pnl_section" ("id", "name_he", "kind", "position", "default_open")
VALUES ('excluded', 'לא בדוח', 'excluded', 1000, false)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Reut: the office rent Kastra collects is not operational.
INSERT INTO "pnl_account_setting" ("company_id", "account_key", "section_id")
SELECT a."company_id", a."account_key", 'excluded'
FROM "pnl_account" a
JOIN "hashavshevet_company" c ON c."id" = a."company_id"
WHERE c."pnl_enabled" AND c."name_he" LIKE 'קסטרא טומאיי%' AND a."account_key" = 'הכנסות שכד'
ON CONFLICT ("company_id", "account_key") DO UPDATE SET "section_id" = EXCLUDED."section_id";
