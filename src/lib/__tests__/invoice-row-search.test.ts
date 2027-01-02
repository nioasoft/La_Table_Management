import { describe, expect, it } from "vitest";

import { filterInvoiceRows, getInvoiceRowSearchText } from "@/lib/invoice-row-search";

const row = (i: number, over = {}) => ({
  clientName: "לקוח",
  clientCode: "AB",
  franchiseeName: `זכיין ${i}`,
  reportTotalAmount: 1000 + i,
  invoiceAmount: null,
  invoiceAmountExVat: null,
  difference: null,
  verificationStatus: "matched" as const,
  ...over,
});
const rows = [
  ...Array.from({ length: 120 }, (_, i) => row(i)),
  row(500, { invoiceAmount: 1234.5, difference: -42.1, verificationStatus: "mismatch" as const }),
];
const search = (term: string) => filterInvoiceRows(rows, rows.map(getInvoiceRowSearchText), term);

describe("invoice row search", () => {
  it("finds a row that is beyond the first page", () => {
    expect(search("זכיין 119")).toEqual([rows[119]]);
  });

  it.each(["1,234.50", "1234.5", "₪1,234", "-42.10", "חריג"])("finds the row that shows %s", (term) => {
    expect(search(term)).toEqual([rows[120]]);
  });

  it("returns the same rows for an empty search and none for an unknown one", () => {
    expect(search("  ")).toBe(rows);
    expect(search("לא קיים")).toEqual([]);
  });

  it("ignores case and does not match across cells", () => {
    expect(search("ab")).toHaveLength(rows.length);
    expect(search("לקוחab")).toEqual([]);
  });
});
