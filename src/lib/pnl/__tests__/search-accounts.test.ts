import { describe, expect, it } from "vitest";

import type { PnlReport } from "../build-report";
import { searchAccounts } from "../search-accounts";

const account = (accountKey: string, name: string, originalName: string | null = null) => ({ accountKey, name, originalName });
const report = {
  sections: [
    { id: "food", name: "עלות מזון", accounts: [account("100", "ירקות הגליל"), account("101", 'בשר בע"מ')] },
    { id: "rent", name: "שכירות", accounts: [account("745A", "שכר דירה", 'שכ"ד סניף')] },
  ],
} as unknown as PnlReport;
const keys = (query: string) => searchAccounts(report, query).map((m) => m.accountKey);

describe("searchAccounts", () => {
  it("finds by part of the name and says where the account sits", () => {
    expect(searchAccounts(report, "ירק")).toEqual([{ sectionId: "food", sectionName: "עלות מזון", accountKey: "100", name: "ירקות הגליל" }]);
  });

  it("finds a renamed account also by its name in Hashavshevet, whatever the quotes", () => {
    for (const query of ['שכ"ד', "שכ״ד", "שכד", "שכר דירה"]) expect(keys(query), query).toEqual(["745A"]);
  });

  it("needs every word, in any order, and ignores case", () => {
    expect(keys("הגליל ירקות")).toEqual(["100"]);
    expect(keys("ירקות דירה")).toEqual([]);
    expect(keys("745a")).toEqual(["745A"]);
  });

  it("an empty search, or only quotes, finds nothing", () => {
    for (const query of ["", "   ", '"']) expect(keys(query)).toEqual([]);
  });
});
