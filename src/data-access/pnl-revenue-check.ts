import { and, eq, inArray, sql } from "drizzle-orm";

import { database } from "@/db";
import { client, clientDocument, franchisee, franchiseeBilling, pnlMovement } from "@/db/schema";
import type { RevenueCheckInput } from "@/lib/pnl/revenue-check";

/** The income account of a restaurant that has none of its own; the journal export writes to it too. */
const DEFAULT_INCOME_ACCOUNT = "הכנסות";

/** Hashavshevet, Tabit and the client reports for one company and month (YYYY-MM). null = no restaurant is linked to it. */
export async function loadRevenueCheckSource(companyId: string, month: string): Promise<RevenueCheckInput | null> {
  const [year, monthNumber] = month.split("-").map(Number);
  const restaurants = await database
    .select({
      id: franchisee.id,
      name: franchisee.name,
      incomeAccount: franchisee.hashavshevetRevenueAccount,
      receipts: franchiseeBilling.receipts,
      tips: franchiseeBilling.tips,
      grossBase: franchiseeBilling.grossBase,
      netBase: franchiseeBilling.netBase,
    })
    .from(franchisee)
    .leftJoin(
      franchiseeBilling,
      and(eq(franchiseeBilling.franchiseeId, franchisee.id), eq(franchiseeBilling.periodYear, year), eq(franchiseeBilling.periodMonth, monthNumber))
    )
    .where(and(eq(franchisee.hashavshevetCompanyId, companyId), eq(franchisee.isActive, true)));
  if (restaurants.length === 0) return null;

  const incomeAccounts = [...new Set(restaurants.map((r) => r.incomeAccount?.trim() || DEFAULT_INCOME_ACCOUNT))];
  const [income, documents] = await Promise.all([
    database
      .select({ total: sql<string>`coalesce(sum(${pnlMovement.amount}), 0)` })
      .from(pnlMovement)
      .where(and(eq(pnlMovement.companyId, companyId), eq(pnlMovement.month, month), inArray(pnlMovement.accountKey, incomeAccounts))),
    database
      .select({
        clientId: client.id,
        clientName: client.name,
        clientCode: client.code,
        documentType: clientDocument.documentType,
        amount: clientDocument.totalAmount,
        netAmount: clientDocument.netAmount,
        invoiceNumber: clientDocument.invoiceNumber,
      })
      .from(clientDocument)
      .innerJoin(client, eq(client.id, clientDocument.clientId))
      .where(
        and(
          inArray(clientDocument.franchiseeId, restaurants.map((r) => r.id)),
          eq(clientDocument.periodYear, year),
          eq(clientDocument.periodMonth, monthNumber),
          inArray(clientDocument.documentType, ["client_report", "tabit_report"])
        )
      ),
  ]);

  return {
    ledger: Number(income[0].total),
    restaurants: restaurants.map(({ name, receipts, tips, grossBase, netBase }) => ({
      name,
      // A month without sales has no VAT factor, and nothing to compare.
      turnover:
        Number(netBase) > 0 ? { receipts: Number(receipts), tips: Number(tips), vatFactor: Number(grossBase) / Number(netBase) } : null,
    })),
    documents: documents.flatMap(({ documentType, amount, netAmount, invoiceNumber, ...d }) =>
      amount === null
        ? []
        : [
            {
              ...d,
              side: documentType === "client_report" ? ("client" as const) : ("tabit" as const),
              amount: Number(amount),
              netAmount: netAmount === null ? null : Number(netAmount),
              hasInvoice: Boolean(invoiceNumber),
            },
          ]
    ),
  };
}
