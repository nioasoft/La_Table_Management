/**
 * Labor cost is read by department: wages, national insurance and pension of the kitchen are one line.
 * The bookkeeper's sort codes mix departments (one code holds dishwashers and couriers in one company,
 * couriers and checkers in another), but the account's name always says which one it is.
 */

export interface Department {
  id: string;
  name: string;
}

export const LABOR_SECTION = "labor";

const DEPARTMENTS: ReadonlyArray<Department & { pattern: RegExp }> = [
  { id: "owners", name: "בעלים", pattern: /בעלים/ },
  { id: "management", name: "הנהלה", pattern: /הנהל|מנהל/ },
  { id: "kitchen", name: "מטבח", pattern: /מטבח|הכנסות זקופות/ },
  { id: "bar", name: "ברמנים", pattern: /ברמנ|ברמן/ },
  { id: "hosts", name: "מארחות", pattern: /מארח/ },
  { id: "waiters", name: "מלצרים", pattern: /מלצר/ },
  { id: "checkers", name: "צ'קרים", pattern: /צ['׳`]?קר/ },
  { id: "couriers", name: "שליחים", pattern: /שליח|משלוחן/ },
  { id: "shift-leads", name: "אחמ\"שים", pattern: /אחמ["״]?ש/ },
  { id: "supervisors", name: "משגיחים", pattern: /משגיח/ },
  { id: "dishwashers", name: "שוטפי כלים", pattern: /שוטפ|שוטף/ },
  { id: "runners", name: "פיקולו", pattern: /פיקולו/ },
  { id: "trainees", name: "מתלמדים", pattern: /מתלמד/ },
  { id: "natanzon", name: "נתנזון", pattern: /נתנזון/ },
  // Accounts of the whole staff. The full name only: "שכר עבודה" also opens the name of every department's account.
  { id: "general", name: "שכ\"ע כללי", pattern: /^(שכר עבודה|הוצאות מס מעסיקים|דלק)$/ },
  // Their cost and the income from lending them to a sister company, so the line is the net cost.
  { id: "subcontractors", name: "שכ\"ע קבלני משנה", pattern: /קבלן|קבלני/ },
];

/** null = belongs to no department (reserve duty, car expenses): a line of its own. */
export function departmentOf(accountName: string): Department | null {
  const found = DEPARTMENTS.find((d) => d.pattern.test(accountName));
  return found ? { id: found.id, name: found.name } : null;
}
