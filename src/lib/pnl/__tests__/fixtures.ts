/** Synthetic H-Connect rows with the real column names. The repo is public: never paste real rows here. */

export function ledgerRow(over: {
  key: string;
  valueDate: string;
  amount: number;
  name?: string;
  docDate?: string;
  details?: string | null;
  docType?: string | null;
  ref1?: number | null;
  ref2?: number | null;
}): Record<string, unknown> {
  return {
    "מפתח חשבון": over.key,
    "שם חשבון": over.name ?? `חשבון ${over.key}`,
    'ס"ת': over.docType ?? null,
    תאריך: `${over.docDate ?? over.valueDate}T00:00:00.000Z`,
    "תאריך ערך": `${over.valueDate}T00:00:00.000Z`,
    "אסמכתא 1": over.ref1 === undefined ? 100 : over.ref1,
    "אסמכתא 2": over.ref2 === undefined ? 0 : over.ref2,
    פרטים: over.details === undefined ? "חשבונית" : over.details,
    "סכום שקל": over.amount,
    "יתרה מצטברת שקל": 0,
  };
}

export function balanceRow(key: string, sortCode: number, balance: number, name = `חשבון ${key}`) {
  return { "קוד מיון": sortCode, "מפתח חשבון": key, "שם החשבון": name, יתרה: balance };
}
