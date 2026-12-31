import { and, eq, isNull, max, sql } from "drizzle-orm";
import type { database } from "@/db";
import { reconciliationSession } from "@/db/schema";
import { ReconciliationSessionError } from "@/lib/reconciliation-session-errors";

type Tx = Parameters<Parameters<typeof database.transaction>[0]>[0];

type Period = { supplierId: string; periodStartDate: string; periodEndDate: string };

/**
 * Reserve the next run number of a (supplier, period) inside `tx`.
 *
 * One active session per period is the invariant everything else relies on.
 * Two creates seconds apart (a stale tab, a second user) used to leave two
 * active runs, N and N+1; rebuilding N then tried to insert N+1 and failed
 * (דגי הקיבוצים Q3 2026). The transaction-scoped lock serializes writers of the
 * same period, and the number is always max+1 over ALL runs, archived included,
 * because the unique index covers them too.
 *
 * `replacesId` is the active session this run takes over from (rebuild,
 * match-all). Without it, an existing active session is an error.
 */
export async function reserveRunNumber(
  tx: Tx,
  { supplierId, periodStartDate, periodEndDate }: Period,
  replacesId?: string
): Promise<number> {
  const lockKey = `reconciliation_session:${supplierId}:${periodStartDate}:${periodEndDate}`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);

  const samePeriod = and(
    eq(reconciliationSession.supplierId, supplierId),
    eq(reconciliationSession.periodStartDate, periodStartDate),
    eq(reconciliationSession.periodEndDate, periodEndDate)
  );

  if (replacesId) {
    const [source] = await tx
      .select({ archivedAt: reconciliationSession.archivedAt })
      .from(reconciliationSession)
      .where(eq(reconciliationSession.id, replacesId))
      .limit(1);
    if (!source) {
      throw new ReconciliationSessionError("not_found", `Source session ${replacesId} not found`);
    }
    if (source.archivedAt) {
      throw new ReconciliationSessionError("archived", `Source session ${replacesId} is archived`);
    }
  } else {
    const [active] = await tx
      .select({ id: reconciliationSession.id })
      .from(reconciliationSession)
      .where(and(samePeriod, isNull(reconciliationSession.archivedAt)))
      .limit(1);
    if (active) {
      throw new ReconciliationSessionError(
        "active_exists",
        `Active session ${active.id} already exists for this period`
      );
    }
  }

  const [maxRun] = await tx
    .select({ value: max(reconciliationSession.runNumber) })
    .from(reconciliationSession)
    .where(samePeriod);
  return (maxRun?.value ?? 0) + 1;
}
