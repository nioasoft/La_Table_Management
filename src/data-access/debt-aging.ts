import { and, asc, count, eq, inArray, isNotNull, max } from "drizzle-orm";

import { database } from "@/db";
import { debtReminderLog, emailLog, hashavshevetCompany, hashavshevetReport, supplier, supplierOpenDebt } from "@/db/schema";
import { paymentContactOf } from "@/lib/debt-aging/contact";
import { debtKey, DEBT_ESCALATION_ENTITY, escalatedKeysOf } from "@/lib/debt-aging/escalation";
import type { DebtLine, SupplierDebtInput } from "@/lib/debt-aging/reminders";
import { israelToday } from "@/lib/debt-aging/schedule";
import type { DebtCompany, DebtSyncStore } from "@/lib/debt-aging/sync";

/** Persistence for supplier debt aging and payment reminders. */

const AGING_REPORT_CODE = "aging";
/** A reminder row in either state may already have reached the supplier. */
const COUNTED_AS_SENT = ["sent", "sending"];

export interface DebtCompanyStatus {
  id: string;
  nameHe: string;
  remindersEnabled: boolean;
  syncedAt: Date | null;
  syncError: string | null;
}

export interface DebtOverviewData {
  companies: DebtCompanyStatus[];
  suppliers: SupplierDebtInput[];
}

export const debtSyncStore: DebtSyncStore = {
  async getAgingReport() {
    const [row] = await database
      .select()
      .from(hashavshevetReport)
      .where(eq(hashavshevetReport.code, AGING_REPORT_CODE))
      .limit(1);
    return row ? { encryptReportData: row.encryptReportData, paramsData: row.paramsData } : null;
  },

  async listDebtCompanies() {
    const rows = await database
      .select({
        id: hashavshevetCompany.id,
        fileName: hashavshevetCompany.fileName,
        nameHe: hashavshevetCompany.nameHe,
        debtSortCode: hashavshevetCompany.debtSortCode,
      })
      .from(hashavshevetCompany)
      .where(isNotNull(hashavshevetCompany.debtSortCode))
      .orderBy(asc(hashavshevetCompany.nameHe));
    return rows.filter((r): r is DebtCompany => r.debtSortCode !== null);
  },

  async listSupplierCodes() {
    return database
      .select({ id: supplier.id, hashavshevetCode: supplier.hashavshevetCode })
      .from(supplier)
      .where(isNotNull(supplier.hashavshevetCode));
  },

  async replaceCompanyDebts(companyId, debts, syncedAt) {
    await database.transaction(async (tx) => {
      await tx.delete(supplierOpenDebt).where(eq(supplierOpenDebt.companyId, companyId));
      if (debts.length > 0) {
        await tx.insert(supplierOpenDebt).values(
          debts.map((d) => ({
            companyId,
            supplierId: d.supplierId,
            accountKey: d.accountKey,
            openAmount: d.openAmount.toFixed(2),
            oldestOpenDate: d.oldestOpenDate,
            oldestReference: d.oldestReference,
            syncedAt,
          }))
        );
      }
      await tx
        .update(hashavshevetCompany)
        .set({ debtSyncedAt: syncedAt, debtSyncError: null })
        .where(eq(hashavshevetCompany.id, companyId));
    });
  },

  async markSyncFailed(companyId, message) {
    await database
      .update(hashavshevetCompany)
      .set({ debtSyncError: message })
      .where(eq(hashavshevetCompany.id, companyId));
  },
};

/** Everything the planner needs: companies, every supplier's debt lines, and the last reminder date. */
export async function loadDebtOverviewData(): Promise<DebtOverviewData> {
  const companyRows = await database
    .select({
      id: hashavshevetCompany.id,
      nameHe: hashavshevetCompany.nameHe,
      remindersEnabled: hashavshevetCompany.debtRemindersEnabled,
      syncedAt: hashavshevetCompany.debtSyncedAt,
      syncError: hashavshevetCompany.debtSyncError,
    })
    .from(hashavshevetCompany)
    .where(isNotNull(hashavshevetCompany.debtSortCode))
    .orderBy(asc(hashavshevetCompany.nameHe));
  const companies = new Map(companyRows.map((c) => [c.id, c]));

  const debtRows = await database
    .select({
      companyId: supplierOpenDebt.companyId,
      supplierId: supplierOpenDebt.supplierId,
      openAmount: supplierOpenDebt.openAmount,
      oldestOpenDate: supplierOpenDebt.oldestOpenDate,
      supplierName: supplier.name,
      paymentEmail: supplier.paymentEmail,
      contactName: supplier.contactName,
      contactEmail: supplier.contactEmail,
      secondaryContactName: supplier.secondaryContactName,
      secondaryContactEmail: supplier.secondaryContactEmail,
      paused: supplier.debtRemindersPaused,
      paymentDay: supplier.paymentDayOfMonth,
    })
    .from(supplierOpenDebt)
    .innerJoin(supplier, eq(supplier.id, supplierOpenDebt.supplierId));

  const supplierIds = [...new Set(debtRows.map((d) => d.supplierId))];
  const lastSent = new Map<string, string>();
  if (supplierIds.length > 0) {
    const logRows = await database
      .select({ supplierId: debtReminderLog.supplierId, lastSentOn: max(debtReminderLog.sentOn) })
      .from(debtReminderLog)
      .where(and(inArray(debtReminderLog.supplierId, supplierIds), inArray(debtReminderLog.status, COUNTED_AS_SENT)))
      .groupBy(debtReminderLog.supplierId);
    for (const r of logRows) if (r.lastSentOn) lastSent.set(r.supplierId, r.lastSentOn);
  }

  const bySupplier = new Map<string, SupplierDebtInput & { lines: DebtLine[] }>();
  for (const d of debtRows) {
    const company = companies.get(d.companyId);
    if (!company) continue;
    const contact = paymentContactOf(d);
    const entry = bySupplier.get(d.supplierId) ?? {
      supplierId: d.supplierId,
      supplierName: d.supplierName,
      email: contact.email,
      contactName: contact.name,
      paused: d.paused,
      paymentDay: d.paymentDay,
      lastSentOn: lastSent.get(d.supplierId) ?? null,
      lines: [],
    };
    entry.lines.push({
      companyId: company.id,
      companyName: company.nameHe,
      remindersEnabled: company.remindersEnabled,
      openAmount: Number(d.openAmount),
      oldestOpenDate: d.oldestOpenDate,
      syncedOn: company.syncedAt ? israelToday(company.syncedAt) : null,
    });
    bySupplier.set(d.supplierId, entry);
  }
  return { companies: companyRows, suppliers: [...bySupplier.values()] };
}

/** null when no such commission-collecting company exists. */
export async function setCompanyRemindersEnabled(
  companyId: string,
  enabled: boolean,
  userId: string
): Promise<boolean> {
  const rows = await database
    .update(hashavshevetCompany)
    .set({ debtRemindersEnabled: enabled, updatedAt: new Date(), updatedBy: userId })
    .where(and(eq(hashavshevetCompany.id, companyId), isNotNull(hashavshevetCompany.debtSortCode)))
    .returning({ id: hashavshevetCompany.id });
  return rows.length > 0;
}

export async function setSupplierRemindersPaused(supplierId: string, paused: boolean): Promise<boolean> {
  const rows = await database
    .update(supplier)
    .set({ debtRemindersPaused: paused, updatedAt: new Date() })
    .where(eq(supplier.id, supplierId))
    .returning({ id: supplier.id });
  return rows.length > 0;
}

export interface ReminderClaim {
  supplierId: string;
  sentOn: string;
  toEmail: string;
  totalAmount: number;
  oldestOpenDate: string;
  dueDate: string;
  details: Array<{ companyName: string; amount: number; oldestOpenDate: string }>;
}

/**
 * Reserves today's reminder for the supplier before the email goes out.
 * Returns null if a row for that supplier and day already exists, so two
 * overlapping runs can never email the same supplier twice in a day.
 */
export async function claimReminder(claim: ReminderClaim): Promise<string | null> {
  const [row] = await database
    .insert(debtReminderLog)
    .values({ ...claim, status: "sending", totalAmount: claim.totalAmount.toFixed(2) })
    .onConflictDoNothing({ target: [debtReminderLog.supplierId, debtReminderLog.sentOn] })
    .returning({ id: debtReminderLog.id });
  return row?.id ?? null;
}

export async function finishReminder(id: string, status: "sent" | "failed", error?: string): Promise<void> {
  await database
    .update(debtReminderLog)
    .set({ status, error: error ?? null, updatedAt: new Date() })
    .where(eq(debtReminderLog.id, id));
}

/** How many reminders each still-open debt already got, by `debtKey` (supplier + its oldest open invoice). */
export async function countRemindersByDebt(supplierIds: readonly string[]): Promise<Map<string, number>> {
  if (supplierIds.length === 0) return new Map();
  const rows = await database
    .select({
      supplierId: debtReminderLog.supplierId,
      oldestOpenDate: debtReminderLog.oldestOpenDate,
      sent: count(),
    })
    .from(debtReminderLog)
    .where(and(inArray(debtReminderLog.supplierId, [...supplierIds]), inArray(debtReminderLog.status, COUNTED_AS_SENT)))
    .groupBy(debtReminderLog.supplierId, debtReminderLog.oldestOpenDate);
  return new Map(rows.map((r) => [debtKey(r), r.sent]));
}

/** Debts already reported to Reut. A failed email does not count, so the next run retries it. */
export async function listEscalatedDebtKeys(): Promise<Set<string>> {
  const rows = await database
    .select({ metadata: emailLog.metadata })
    .from(emailLog)
    .where(and(eq(emailLog.entityType, DEBT_ESCALATION_ENTITY), inArray(emailLog.status, ["pending", "sent", "delivered"])));
  return new Set(rows.flatMap((r) => escalatedKeysOf(r.metadata)));
}
