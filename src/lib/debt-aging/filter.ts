import type { SupplierPlan } from "./reminders";

/** Lowercase, Hebrew gershayim/geresh as ASCII quotes, single spaces: "בע״מ" and 'בע"מ' match. */
function normalize(text: string): string {
  return text.toLowerCase().replace(/״/g, '"').replace(/׳/g, "'").replace(/\s+/g, " ").trim();
}

function searchableText(plan: SupplierPlan): string {
  return normalize(
    [plan.supplierName, plan.email ?? "", plan.contactName ?? "", ...plan.lines.map((l) => l.companyName)].join(" | ")
  );
}

/**
 * The plans whose supplier name, email, contact name or owing company contains `query`.
 * A blank query keeps every plan. Order is preserved (largest debt first, as built).
 */
export function filterPlans(plans: readonly SupplierPlan[], query: string): SupplierPlan[] {
  const needle = normalize(query);
  if (!needle) return [...plans];
  return plans.filter((plan) => searchableText(plan).includes(needle));
}
