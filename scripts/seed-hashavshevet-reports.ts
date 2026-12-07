/**
 * Loads Hashavshevet's encrypted report definitions (H-Connect `reports`
 * plugin) into hashavshevet_report. The files come from Hashavshevet support
 * (Barbara's 2026-11-10 email "יצוא נתונים ב API") and must never be committed:
 * the repo is public. Upserts by code; a re-run replaces the definition.
 *
 * Usage:
 *   npx dotenv -e .env -- npx tsx scripts/seed-hashavshevet-reports.ts \
 *     aging=/path/aging.txt ledger=/path/ledger.txt trial_balance=/path/pnl.txt [--dry]
 */
import { readFileSync } from "node:fs";

const NAMES: Record<string, string> = {
  aging: "גיול חובות",
  ledger: "כרטסת",
  trial_balance: "מאזן + רווח והפסד",
};

interface ReportFile {
  encrypt_reportData: string;
  params_data: Array<Record<string, string>>;
}

function readReport(path: string): ReportFile {
  const raw = readFileSync(path, "utf8").replace(/^﻿/, "").trim();
  const json = JSON.parse(raw) as Partial<ReportFile>;
  if (typeof json.encrypt_reportData !== "string" || !Array.isArray(json.params_data)) {
    throw new Error(`${path}: not a Hashavshevet report definition`);
  }
  return { encrypt_reportData: json.encrypt_reportData, params_data: json.params_data };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const entries = args
    .filter((a) => a.includes("="))
    .map((a) => {
      const [code, path] = a.split("=", 2);
      if (!NAMES[code]) throw new Error(`Unknown report code "${code}" (known: ${Object.keys(NAMES).join(", ")})`);
      return { code, nameHe: NAMES[code], report: readReport(path) };
    });
  if (entries.length === 0) throw new Error("Nothing to load: pass code=path arguments");

  for (const e of entries) {
    console.info(`${dry ? "[dry] " : ""}${e.code}: ${e.report.params_data.length} params`);
  }
  if (dry) return;

  // Dynamic import: no DB pool unless we actually write.
  const { database, pool } = await import("../src/db");
  const { hashavshevetReport } = await import("../src/db/schema");
  try {
    for (const e of entries) {
      await database
        .insert(hashavshevetReport)
        .values({
          code: e.code,
          nameHe: e.nameHe,
          encryptReportData: e.report.encrypt_reportData,
          paramsData: e.report.params_data,
        })
        .onConflictDoUpdate({
          target: hashavshevetReport.code,
          set: {
            nameHe: e.nameHe,
            encryptReportData: e.report.encrypt_reportData,
            paramsData: e.report.params_data,
            updatedAt: new Date(),
          },
        });
    }
    console.info(`Loaded ${entries.length} report definition(s).`);
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
