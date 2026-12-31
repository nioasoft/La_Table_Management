import { describe, expect, it } from "vitest";
import { matchesSearch } from "@/lib/text-search";

const row = ["דגי הקיבוצים שיווק בע״מ", "DAGEI_HAKIBUTZIM"];

describe("matchesSearch", () => {
  it.each(["", "  ", "דגי", "קיבוצים", "קיבוצים דגי", 'בע"מ', "בעמ", "dagei", "dagei_hak", " דגי  ה"])(
    "matches %j",
    (query) => expect(matchesSearch(row, query)).toBe(true)
  );

  it.each(["לוריא", "דגי לוריא"])("does not match %j", (query) =>
    expect(matchesSearch(row, query)).toBe(false)
  );

  it("copes with a missing fields", () => {
    expect(matchesSearch([null, undefined], "דגי")).toBe(false);
    expect(matchesSearch(["דגי", null], "דגי")).toBe(true);
  });
});
