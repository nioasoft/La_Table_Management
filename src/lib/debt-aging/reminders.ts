import { expectedPaymentDate, firstReminderDate, reminderDecision, type IsWorkday, type ReminderReason } from "./schedule";

/** Below this total a balance is rounding dust, not a debt worth an email. */
export const MIN_OWED_FOR_REMINDER = 10;

export interface DebtLine {
  companyId: string;
  companyName: string;
  remindersEnabled: boolean;
  openAmount: number;
  oldestOpenDate: string;
  /** Israel date of the company's last successful aging pull. */
  syncedOn: string | null;
}

export interface SupplierDebtInput {
  supplierId: string;
  supplierName: string;
  email: string | null;
  /** Whom the email greets; null = plain "שלום". */
  contactName: string | null;
  paused: boolean;
  /** Day of the month the supplier always pays (1–31); null = plain שוטף+30. */
  paymentDay: number | null;
  lastSentOn: string | null;
  lines: readonly DebtLine[];
}

/**
 * send     — goes out in today's run.
 * dry_run  — would go out, but no company it owes has reminders switched on.
 * stale    — would go out, but a company's aging was not pulled today (maybe already paid).
 * no_email — would go out, but the supplier card has no email.
 */
export type PlanStatus = Exclude<ReminderReason, "send"> | "send" | "dry_run" | "stale" | "no_email" | "paused";

export interface SupplierPlan {
  supplierId: string;
  supplierName: string;
  email: string | null;
  contactName: string | null;
  status: PlanStatus;
  totalOwed: number;
  oldestOpenDate: string;
  /** When payment is expected: שוטף+30, or the supplier's payment day after it. */
  dueDate: string;
  paymentDay: number | null;
  nextDate: string | null;
  lastSentOn: string | null;
  /** The per-company debts the email lists. */
  lines: DebtLine[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function sendStatus(input: SupplierDebtInput, basis: readonly DebtLine[], today: string): PlanStatus {
  if (!input.email) return "no_email";
  if (basis.some((l) => l.syncedOn !== today)) return "stale";
  if (!basis.some((l) => l.remindersEnabled)) return "dry_run";
  return "send";
}

/**
 * One supplier's reminder plan for `today`, or null when it owes nothing.
 * Only companies with reminders on count toward a live email; when none is on,
 * the plan is computed from all of them so the screen shows what would happen.
 */
export function planSupplier(input: SupplierDebtInput, today: string, isWorkday: IsWorkday): SupplierPlan | null {
  const owed = input.lines.filter((l) => l.openAmount > 0);
  const enabled = owed.filter((l) => l.remindersEnabled);
  const basis = enabled.length > 0 ? enabled : owed;
  const totalOwed = round2(basis.reduce((sum, l) => sum + l.openAmount, 0));
  if (totalOwed < MIN_OWED_FOR_REMINDER) return null;

  const oldestOpenDate = basis.map((l) => l.oldestOpenDate).sort()[0];
  const dueDate = expectedPaymentDate(oldestOpenDate, input.paymentDay);
  const startDate = firstReminderDate(oldestOpenDate, input.paymentDay);
  const base = {
    supplierId: input.supplierId,
    supplierName: input.supplierName,
    email: input.email,
    contactName: input.contactName,
    totalOwed,
    oldestOpenDate,
    dueDate,
    paymentDay: input.paymentDay,
    lastSentOn: input.lastSentOn,
    lines: [...basis].sort((a, b) => b.openAmount - a.openAmount),
  };
  if (input.paused) return { ...base, status: "paused", nextDate: null };

  const decision = reminderDecision({ startDate, today, lastSentOn: input.lastSentOn, isWorkday });
  if (!decision.send) return { ...base, status: decision.reason, nextDate: decision.nextDate };
  return { ...base, status: sendStatus(input, basis, today), nextDate: today };
}
