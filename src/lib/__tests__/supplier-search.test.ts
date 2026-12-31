import { describe, expect, it } from "vitest";
import { matchesSupplierSearch } from "@/lib/supplier-search";

const row = { supplierName: "דגי הקיבוצים שיווק בע״מ", supplierCode: "DAGEI_HAKIBUTZIM" };

describe("matchesSupplierSearch", () => {
  it.each(["", "  ", "דגי", "קיבוצים", "קיבוצים דגי", 'בע"מ', "בעמ", "dagei", "dagei_hak", " דגי  ה"])(
    "matches %j",
    (query) => expect(matchesSupplierSearch(row, query)).toBe(true)
  );

  it.each(["לוריא", "דגי לוריא"])("does not match %j", (query) =>
    expect(matchesSupplierSearch(row, query)).toBe(false)
  );

  it("copes with a missing name or code", () => {
    expect(matchesSupplierSearch({ supplierName: null }, "דגי")).toBe(false);
    expect(matchesSupplierSearch({ supplierName: "דגי" }, "דגי")).toBe(true);
  });
});
