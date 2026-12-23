import type { PnlReport } from "./build-report";

export interface AccountMatch {
  sectionId: string;
  sectionName: string;
  accountKey: string;
  name: string;
}

/** Hebrew initials are typed with any of these, or without. */
const QUOTES = /["'`׳״”“’‘]/g;
const normalize = (text: string): string => text.replace(QUOTES, "").toLowerCase();

/** The report's accounts whose name (ours or Hashavshevet's) or key holds every typed word, in the report's order. */
export function searchAccounts(report: Pick<PnlReport, "sections">, query: string): AccountMatch[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return report.sections.flatMap((section) =>
    section.accounts
      .filter((a) => {
        const text = normalize([a.name, a.originalName, a.accountKey].filter(Boolean).join(" "));
        return words.every((word) => text.includes(word));
      })
      .map(({ accountKey, name }) => ({ sectionId: section.id, sectionName: section.name, accountKey, name }))
  );
}
