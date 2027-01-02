import type { InvoiceVerificationFlatRow } from "@/data-access/commission-invoices";

export const VERIFICATION_STATUS_LABELS = {
  matched: "תקין",
  mismatch: "חריג",
  missing_invoice: "חסר חשבונית",
  missing_report: "חסר דוח",
} satisfies Record<InvoiceVerificationFlatRow["verificationStatus"], string>;

type SearchableRow = Pick<
  InvoiceVerificationFlatRow,
  | "clientName"
  | "clientCode"
  | "franchiseeName"
  | "reportTotalAmount"
  | "invoiceAmount"
  | "invoiceAmountExVat"
  | "difference"
  | "verificationStatus"
>;

/** Amounts are searched without separators, so 1,234.50 and 1234.5 both find the row. */
const normalize = (value: string) => value.toLowerCase().replace(/[,₪\u200e\u200f]/g, "").trim();

/** The text a row shows, one line per cell so a search cannot match across cells. */
export function getInvoiceRowSearchText(row: SearchableRow): string {
  const amounts = [row.reportTotalAmount, row.invoiceAmount, row.invoiceAmountExVat, row.difference];
  return [
    row.clientName,
    row.clientCode ?? "",
    row.franchiseeName,
    VERIFICATION_STATUS_LABELS[row.verificationStatus],
    ...amounts.map((amount) => amount?.toFixed(2) ?? ""),
  ]
    .map(normalize)
    .join("\n");
}

export function filterInvoiceRows<T extends SearchableRow>(
  rows: T[],
  searchTexts: string[],
  searchTerm: string
): T[] {
  const search = normalize(searchTerm);
  if (!search) return rows;
  return rows.filter((_, index) => searchTexts[index].includes(search));
}
