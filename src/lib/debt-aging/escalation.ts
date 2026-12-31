import type { SupplierPlan } from "./reminders";

/**
 * Reut, 2026-12-31: a supplier that got five reminders and still owes is hers
 * to chase on WhatsApp, so the system tells her. "Still owes" is the only
 * signal: replies to the reminders are not read by the system.
 */
export const ESCALATE_AFTER = 5;

/** `email_log.entity_type` of the alert. Its metadata is the record of who was already reported. */
export const DEBT_ESCALATION_ENTITY = "debt_escalation";

export interface EscalatedSupplier {
  plan: SupplierPlan;
  remindersSent: number;
}

/** One debt = the supplier plus its oldest open invoice. Once that is paid, the count starts over. */
export function debtKey({ supplierId, oldestOpenDate }: { supplierId: string; oldestOpenDate: string }): string {
  return `${supplierId}|${oldestOpenDate}`;
}

export function escalatedKeysOf(metadata: unknown): string[] {
  if (metadata === null || typeof metadata !== "object" || !("debtKeys" in metadata)) return [];
  const { debtKeys } = metadata;
  return Array.isArray(debtKeys) ? debtKeys.filter((k): k is string => typeof k === "string") : [];
}

/** Owing after five reminders, not reported yet, by a balance pulled today. Paused suppliers are left alone. */
export function selectEscalations(
  plans: readonly SupplierPlan[],
  sentByDebt: ReadonlyMap<string, number>,
  alreadyReported: ReadonlySet<string>,
  today: string
): EscalatedSupplier[] {
  return plans.flatMap((plan) => {
    const key = debtKey(plan);
    const remindersSent = sentByDebt.get(key) ?? 0;
    const due =
      remindersSent >= ESCALATE_AFTER &&
      plan.status !== "paused" &&
      !alreadyReported.has(key) &&
      plan.lines.every((l) => l.syncedOn === today);
    return due ? [{ plan, remindersSent }] : [];
  });
}
