import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { database } from "@/db";
import { hashavshevetCompany, pnlPublication, user, userCompanyAccess } from "@/db/schema";
import type { PnlReport } from "@/lib/pnl/build-report";

import type { PnlMovementRow } from "./pnl";

/**
 * Approved months and who may see them. Everything a view-only user reads goes through the
 * `viewer…` functions, which take the signed-in user's id and check the restaurant and the
 * approval in the same query.
 */

export interface PublicationInfo {
  version: number;
  publishedAt: Date;
  report: PnlReport;
}

const isCurrent = (companyId: string, month: string) =>
  and(eq(pnlPublication.companyId, companyId), eq(pnlPublication.month, month), isNull(pnlPublication.withdrawnAt));

export async function getPublication(companyId: string, month: string): Promise<PublicationInfo | null> {
  const [row] = await database
    .select({ version: pnlPublication.version, publishedAt: pnlPublication.publishedAt, report: pnlPublication.report })
    .from(pnlPublication)
    .where(isCurrent(companyId, month))
    .orderBy(desc(pnlPublication.version))
    .limit(1);
  return row ?? null;
}

interface NewPublication {
  companyId: string;
  month: string;
  report: PnlReport;
  movements: PnlMovementRow[];
  userId: string;
}

/** A new version; the earlier ones stay on record. Two approvals at the same moment: the primary key lets one through. */
export async function savePublication({ companyId, month, report, movements, userId }: NewPublication): Promise<number> {
  const [{ last }] = await database
    .select({ last: sql<number>`coalesce(max(${pnlPublication.version}), 0)::int` })
    .from(pnlPublication)
    .where(and(eq(pnlPublication.companyId, companyId), eq(pnlPublication.month, month)));
  const version = last + 1;
  await database.insert(pnlPublication).values({ companyId, month, version, report, movements, publishedBy: userId, publishedAt: new Date() });
  return version;
}

/** Hides the month from its viewers, every version of it. */
export async function withdrawPublication(companyId: string, month: string): Promise<void> {
  await database.update(pnlPublication).set({ withdrawnAt: new Date() }).where(isCurrent(companyId, month));
}

export interface ViewerCompany {
  id: string;
  nameHe: string;
  /** The approved months, newest first. */
  months: string[];
}

export async function viewerCompanies(userId: string): Promise<ViewerCompany[]> {
  const rows = await database
    .select({ id: hashavshevetCompany.id, nameHe: hashavshevetCompany.nameHe, month: pnlPublication.month })
    .from(userCompanyAccess)
    .innerJoin(hashavshevetCompany, and(eq(hashavshevetCompany.id, userCompanyAccess.companyId), eq(hashavshevetCompany.pnlEnabled, true)))
    .leftJoin(pnlPublication, and(eq(pnlPublication.companyId, userCompanyAccess.companyId), isNull(pnlPublication.withdrawnAt)))
    .where(eq(userCompanyAccess.userId, userId))
    .orderBy(asc(hashavshevetCompany.nameHe), desc(pnlPublication.month));
  const companies = new Map<string, ViewerCompany>();
  for (const { id, nameHe, month } of rows) {
    const company = companies.get(id) ?? { id, nameHe, months: [] };
    if (month !== null && !company.months.includes(month)) company.months.push(month);
    companies.set(id, company);
  }
  return [...companies.values()];
}

/** The current approved version, only if this user was given the restaurant. */
const viewerRow = (userId: string, companyId: string, month: string) => ({
  join: and(eq(userCompanyAccess.companyId, pnlPublication.companyId), eq(userCompanyAccess.userId, userId)),
  company: and(eq(hashavshevetCompany.id, pnlPublication.companyId), eq(hashavshevetCompany.pnlEnabled, true)),
  where: isCurrent(companyId, month),
});

export async function viewerReportOf(userId: string, companyId: string, month: string): Promise<{ report: PnlReport; nameHe: string } | null> {
  const scope = viewerRow(userId, companyId, month);
  const [row] = await database
    .select({ report: pnlPublication.report, nameHe: hashavshevetCompany.nameHe })
    .from(pnlPublication)
    .innerJoin(userCompanyAccess, scope.join)
    .innerJoin(hashavshevetCompany, scope.company)
    .where(scope.where)
    .orderBy(desc(pnlPublication.version))
    .limit(1);
  return row ?? null;
}

/** The same version's report and movements together, so they can not come from two approvals. */
export async function viewerMovementsOf(
  userId: string,
  companyId: string,
  month: string
): Promise<{ report: PnlReport; movements: PnlMovementRow[] } | null> {
  const scope = viewerRow(userId, companyId, month);
  const [row] = await database
    .select({ report: pnlPublication.report, movements: pnlPublication.movements })
    .from(pnlPublication)
    .innerJoin(userCompanyAccess, scope.join)
    .innerJoin(hashavshevetCompany, scope.company)
    .where(scope.where)
    .orderBy(desc(pnlPublication.version))
    .limit(1);
  return row ?? null;
}

/** For the users screen: the names of the restaurants each user was given, by user id. */
export async function companyNamesByUser(): Promise<Record<string, string[]>> {
  const rows = await database
    .select({ userId: userCompanyAccess.userId, nameHe: hashavshevetCompany.nameHe })
    .from(userCompanyAccess)
    .innerJoin(hashavshevetCompany, and(eq(hashavshevetCompany.id, userCompanyAccess.companyId), eq(hashavshevetCompany.pnlEnabled, true)))
    .orderBy(asc(hashavshevetCompany.nameHe));
  const names: Record<string, string[]> = {};
  for (const { userId, nameHe } of rows) (names[userId] ??= []).push(nameHe);
  return names;
}

/** The restaurants a user was given. */
export async function listUserCompanies(userId: string): Promise<string[]> {
  const rows = await database.select({ companyId: userCompanyAccess.companyId }).from(userCompanyAccess).where(eq(userCompanyAccess.userId, userId));
  return rows.map((r) => r.companyId);
}

/** Replaces the user's restaurants. false = no such user, or one of them has no P&L report; nothing is saved then. */
export async function saveUserCompanies(userId: string, companyIds: readonly string[], grantedBy: string): Promise<boolean> {
  const ids = [...new Set(companyIds)];
  const [known, target] = await Promise.all([
    ids.length === 0
      ? []
      : database
          .select({ id: hashavshevetCompany.id })
          .from(hashavshevetCompany)
          .where(and(inArray(hashavshevetCompany.id, ids), eq(hashavshevetCompany.pnlEnabled, true))),
    database.select({ id: user.id }).from(user).where(eq(user.id, userId)).limit(1),
  ]);
  if (known.length !== ids.length || target.length === 0) return false;
  await database.transaction(async (tx) => {
    await tx.delete(userCompanyAccess).where(eq(userCompanyAccess.userId, userId));
    if (ids.length > 0) await tx.insert(userCompanyAccess).values(ids.map((companyId) => ({ userId, companyId, grantedBy, grantedAt: new Date() })));
  });
  return true;
}
