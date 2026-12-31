/** Quotes, geresh and gershayim are typed inconsistently ("בע"מ" / "בע״מ" / "בעמ"), so they never count. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/["'`׳״’”]/g, "")
    .replace(/[\s\-־–_]+/g, " ")
    .trim();
}

/** True when every typed word appears in the supplier's name or code, in any order. An empty query matches all. */
export function matchesSupplierSearch(
  row: { supplierName?: string | null; supplierCode?: string | null },
  query: string
): boolean {
  const haystack = normalize(`${row.supplierName ?? ""} ${row.supplierCode ?? ""}`);
  return normalize(query)
    .split(" ")
    .every((word) => haystack.includes(word));
}
