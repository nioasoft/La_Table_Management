import { and, asc, count, eq, inArray, max, sql } from "drizzle-orm";

import { database } from "@/db";
import {
  agingAccountSetting,
  agingBalance,
  agingClientSetting,
  agingCompany,
  agingReminderLog,
  agingReportLog,
  agingReportSetting,
  client,
  emailLog,
  hashavshevetCompany,
  hashavshevetReport,
} from "@/db/schema";
import { debtOf, type AccountSetting, type ClientCard, type ReminderHistory } from "@/lib/agings/customers";
import type { AgingSyncStore } from "@/lib/agings/sync";
import type { AgingBalance, AgingCompany, AgingKind, AgingReportKind, SupplierRule } from "@/lib/agings/types";
import { escalatedKeysOf } from "@/lib/debt-aging/escalation";

/** Persistence of the customer, supplier and intercompany agings. */

/** A row in either state may already have reached the recipient. */
const COUNTED_AS_SENT = ["sent", "sending"];
/** `email_log.entity_type` of the alert that hands customers over to Reut; its metadata says which. */
export const CUSTOMER_HANDOVER_ENTITY = "customer_debt_handover";

export const agingSyncStore: AgingSyncStore = {
  async getReport(code) {
    const [row] = await database.select().from(hashavshevetReport).where(eq(hashavshevetReport.code, code)).limit(1);
    return row ? { encryptReportData: row.encryptReportData, paramsData: row.paramsData } : null;
  },

  async listCompanies(kind) {
    return database
      .select({
        companyId: agingCompany.companyId,
        fileName: hashavshevetCompany.fileName,
        nameHe: hashavshevetCompany.nameHe,
        sortCode: agingCompany.sortCode,
      })
      .from(agingCompany)
      .innerJoin(hashavshevetCompany, eq(hashavshevetCompany.id, agingCompany.companyId))
      .where(eq(agingCompany.kind, kind))
      .orderBy(sql`${agingCompany.syncedAt} ASC NULLS FIRST`, asc(hashavshevetCompany.nameHe));
  },

  async replaceBalances(kind, companyId, rows, syncedAt) {
    await database.transaction(async (tx) => {
      await tx.delete(agingBalance).where(and(eq(agingBalance.kind, kind), eq(agingBalance.companyId, companyId)));
      if (rows.length > 0) {
        await tx.insert(agingBalance).values(
          rows.map((r) => ({
            companyId,
            kind,
            accountKey: r.accountKey,
            accountName: r.accountName,
            openAmount: r.openAmount.toFixed(2),
            oldestOpenDate: r.oldestOpenDate,
            oldestReference: r.oldestReference,
            recentCredits: r.recentCredits,
            syncedAt,
          }))
        );
      }
      await tx
        .update(agingCompany)
        .set({ syncedAt, syncError: null })
        .where(and(eq(agingCompany.kind, kind), eq(agingCompany.companyId, companyId)));
    });
  },

  async markFailed(kind, companyId, message) {
    await database
      .update(agingCompany)
      .set({ syncError: message })
      .where(and(eq(agingCompany.kind, kind), eq(agingCompany.companyId, companyId)));
  },
};

export async function listAgingCompanies(kind: AgingKind): Promise<AgingCompany[]> {
  return database
    .select({
      companyId: agingCompany.companyId,
      nameHe: hashavshevetCompany.nameHe,
      sendingEnabled: agingCompany.sendingEnabled,
      reportEmail: agingCompany.reportEmail,
      syncedAt: agingCompany.syncedAt,
      syncError: agingCompany.syncError,
    })
    .from(agingCompany)
    .innerJoin(hashavshevetCompany, eq(hashavshevetCompany.id, agingCompany.companyId))
    .where(eq(agingCompany.kind, kind))
    .orderBy(asc(hashavshevetCompany.nameHe));
}

export async function listBalances(kind: AgingKind): Promise<AgingBalance[]> {
  const rows = await database.select().from(agingBalance).where(eq(agingBalance.kind, kind));
  return rows.map((r) => ({
    companyId: r.companyId,
    accountKey: r.accountKey,
    accountName: r.accountName,
    openAmount: Number(r.openAmount),
    oldestOpenDate: r.oldestOpenDate,
    oldestReference: r.oldestReference,
    recentCredits: r.recentCredits,
  }));
}

export async function listAccountSettings(kind: AgingKind): Promise<AccountSetting[]> {
  return database
    .select({
      companyId: agingAccountSetting.companyId,
      accountKey: agingAccountSetting.accountKey,
      clientId: agingAccountSetting.clientId,
      counterCompanyId: agingAccountSetting.counterCompanyId,
      email: agingAccountSetting.email,
      termsDays: agingAccountSetting.termsDays,
      paused: agingAccountSetting.paused,
    })
    .from(agingAccountSetting)
    .where(eq(agingAccountSetting.kind, kind));
}

/** Every client card with its collection fields, active or not: an inactive client can still owe. */
export async function listClientCards(): Promise<ClientCard[]> {
  const rows = await database
    .select({
      id: client.id,
      name: client.name,
      email: client.email,
      contactName: client.contactName,
      hashavshevetCode: client.hashavshevetCode,
      hashavshevetName: client.hashavshevetName,
      hashavshevetByBrand: client.hashavshevetByBrand,
      paymentTerms: client.paymentTerms,
      paymentEmail: agingClientSetting.paymentEmail,
      termsDays: agingClientSetting.termsDays,
      paused: agingClientSetting.paused,
    })
    .from(client)
    .leftJoin(agingClientSetting, eq(agingClientSetting.clientId, client.id))
    .orderBy(asc(client.name));
  return rows.map((r) => ({ ...r, paused: r.paused ?? false }));
}

export async function loadReminderHistory(partyKeys: readonly string[]): Promise<ReminderHistory> {
  const lastSent = new Map<string, string>();
  const sentByDebt = new Map<string, number>();
  if (partyKeys.length === 0) return { lastSent, sentByDebt };
  const rows = await database
    .select({
      partyKey: agingReminderLog.partyKey,
      oldestOpenDate: agingReminderLog.oldestOpenDate,
      lastSentOn: max(agingReminderLog.sentOn),
      sent: count(),
    })
    .from(agingReminderLog)
    .where(and(inArray(agingReminderLog.partyKey, [...partyKeys]), inArray(agingReminderLog.status, COUNTED_AS_SENT)))
    .groupBy(agingReminderLog.partyKey, agingReminderLog.oldestOpenDate);
  for (const r of rows) {
    sentByDebt.set(debtOf(r), r.sent);
    const known = lastSent.get(r.partyKey);
    if (r.lastSentOn && (!known || r.lastSentOn > known)) lastSent.set(r.partyKey, r.lastSentOn);
  }
  return { lastSent, sentByDebt };
}

export interface AgingReminderClaim {
  partyKey: string;
  sentOn: string;
  toEmail: string;
  totalAmount: number;
  oldestOpenDate: string;
  dueDate: string;
  details: Array<{ companyName: string; amount: number; oldestOpenDate: string }>;
}

/** Reserves today's email before it goes out. null = that customer already has one today. */
export async function claimAgingReminder(claim: AgingReminderClaim): Promise<string | null> {
  const [row] = await database
    .insert(agingReminderLog)
    .values({ ...claim, status: "sending", totalAmount: claim.totalAmount.toFixed(2) })
    .onConflictDoNothing({ target: [agingReminderLog.partyKey, agingReminderLog.sentOn] })
    .returning({ id: agingReminderLog.id });
  return row?.id ?? null;
}

export async function finishAgingReminder(id: string, status: "sent" | "failed", error?: string): Promise<void> {
  await database
    .update(agingReminderLog)
    .set({ status, error: error ?? null, updatedAt: new Date() })
    .where(eq(agingReminderLog.id, id));
}

/** Customer debts already handed over. A failed email does not count, so the next run retries it. */
export async function listHandedOverDebts(): Promise<Set<string>> {
  const rows = await database
    .select({ metadata: emailLog.metadata })
    .from(emailLog)
    .where(and(eq(emailLog.entityType, CUSTOMER_HANDOVER_ENTITY), inArray(emailLog.status, ["pending", "sent", "delivered"])));
  return new Set(rows.flatMap((r) => escalatedKeysOf(r.metadata)));
}

export interface ReportSettings {
  sendingEnabled: boolean;
  reportTo: string | null;
  reportCc: string | null;
  monthDay: number;
  supplierRule: SupplierRule;
  supplierPaymentDay: number;
}

export async function getReportSettings(kind: AgingReportKind): Promise<ReportSettings> {
  const [row] = await database.select().from(agingReportSetting).where(eq(agingReportSetting.kind, kind)).limit(1);
  if (!row) throw new Error(`aging_report_setting has no row for ${kind}`);
  const { sendingEnabled, reportTo, reportCc, monthDay, supplierRule, supplierPaymentDay } = row;
  return { sendingEnabled, reportTo, reportCc, monthDay, supplierRule, supplierPaymentDay };
}

export async function updateReportSettings(
  kind: AgingReportKind,
  patch: Partial<ReportSettings>,
  userId: string
): Promise<void> {
  await database
    .update(agingReportSetting)
    .set({ ...patch, updatedAt: new Date(), updatedBy: userId })
    .where(eq(agingReportSetting.kind, kind));
}

/** scope → date of its last report. */
export async function lastReportDates(kind: AgingReportKind): Promise<Map<string, string>> {
  const rows = await database
    .select({ scope: agingReportLog.scope, sentOn: max(agingReportLog.sentOn) })
    .from(agingReportLog)
    .where(and(eq(agingReportLog.kind, kind), inArray(agingReportLog.status, COUNTED_AS_SENT)))
    .groupBy(agingReportLog.scope);
  return new Map(rows.flatMap((r) => (r.sentOn ? [[r.scope, r.sentOn] as const] : [])));
}

export interface ReportClaim {
  kind: AgingReportKind;
  scope: string;
  sentOn: string;
  toEmail: string;
  itemCount: number;
}

/** Reserves today's report. A failed attempt frees the day, so a second run may retry it. */
export async function claimReport(claim: ReportClaim): Promise<string | null> {
  const [row] = await database
    .insert(agingReportLog)
    .values({ ...claim, status: "sending" })
    .onConflictDoUpdate({
      target: [agingReportLog.kind, agingReportLog.scope, agingReportLog.sentOn],
      set: { status: "sending", toEmail: claim.toEmail, itemCount: claim.itemCount, error: null, updatedAt: new Date() },
      setWhere: eq(agingReportLog.status, "failed"),
    })
    .returning({ id: agingReportLog.id });
  return row?.id ?? null;
}

export async function finishReport(id: string, status: "sent" | "failed", error?: string): Promise<void> {
  await database
    .update(agingReportLog)
    .set({ status, error: error ?? null, updatedAt: new Date() })
    .where(eq(agingReportLog.id, id));
}

/** false when this aging has no such company. */
export async function updateAgingCompany(
  kind: AgingKind,
  companyId: string,
  patch: { sendingEnabled?: boolean; reportEmail?: string | null },
  userId: string
): Promise<boolean> {
  const rows = await database
    .update(agingCompany)
    .set({ ...patch, updatedAt: new Date(), updatedBy: userId })
    .where(and(eq(agingCompany.kind, kind), eq(agingCompany.companyId, companyId)))
    .returning({ companyId: agingCompany.companyId });
  return rows.length > 0;
}

export type AccountSettingPatch = Partial<Omit<AccountSetting, "companyId" | "accountKey">>;

export async function saveAccountSetting(
  kind: AgingKind,
  companyId: string,
  accountKey: string,
  patch: AccountSettingPatch,
  userId: string
): Promise<void> {
  const stamp = { updatedAt: new Date(), updatedBy: userId };
  await database
    .insert(agingAccountSetting)
    .values({ kind, companyId, accountKey, ...patch, ...stamp })
    .onConflictDoUpdate({
      target: [agingAccountSetting.kind, agingAccountSetting.companyId, agingAccountSetting.accountKey],
      set: { ...patch, ...stamp },
    });
}

export async function getClientPaymentEmail(clientId: string): Promise<string | null> {
  const [row] = await database
    .select({ paymentEmail: agingClientSetting.paymentEmail })
    .from(agingClientSetting)
    .where(eq(agingClientSetting.clientId, clientId))
    .limit(1);
  return row?.paymentEmail ?? null;
}

export interface ClientSettingPatch {
  paymentEmail?: string | null;
  termsDays?: number | null;
  paused?: boolean;
}

export async function saveClientSetting(clientId: string, patch: ClientSettingPatch, userId: string): Promise<void> {
  const stamp = { updatedAt: new Date(), updatedBy: userId };
  await database
    .insert(agingClientSetting)
    .values({ clientId, ...patch, ...stamp })
    .onConflictDoUpdate({ target: agingClientSetting.clientId, set: { ...patch, ...stamp } });
}
