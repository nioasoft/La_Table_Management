/** Quotes, geresh and gershayim are typed inconsistently ("בע"מ" / "בע״מ" / "בעמ"), so they never count. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/["'`׳״’”]/g, "")
    .replace(/[\s\-־–_]+/g, " ")
    .trim();
}

/** True when every typed word appears in one of the fields, in any order. An empty query matches all. */
export function matchesSearch(fields: (string | null | undefined)[], query: string): boolean {
  const haystack = normalize(fields.filter(Boolean).join(" "));
  return normalize(query)
    .split(" ")
    .every((word) => haystack.includes(word));
}
