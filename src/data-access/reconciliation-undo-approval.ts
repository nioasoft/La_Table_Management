import { and, eq, isNull, inArray } from "drizzle-orm";
import { database } from "@/db";
import {
  reconciliationComparison,
  reconciliationReviewQueue,
  reconciliationSession,
  type ReconciliationComparison,
} from "@/db/schema";
import { recalculateSessionStats } from "@/data-access/reconciliation-v2";

/**
 * Take back a manual approval: the row returns to where it was before.
 *
 * - A row approved from the review queue goes back to the queue (one queue
 *   entry per comparison, so it is reopened rather than created again).
 * - Any other row goes back to needs_review, whatever its difference.
 *
 * The reviewer stamp is cleared, so an undone row no longer counts as human
 * work that blocks an automatic rebuild. Returns null when there is nothing to
 * undo: not manually approved, or the session is archived or its file was
 * already approved / rejected.
 */
export async function undoManualApproval(
  comparisonId: string
): Promise<ReconciliationComparison | null> {
  const updated = await database.transaction(async (tx) => {
    const openSessions = tx
      .select({ id: reconciliationSession.id })
      .from(reconciliationSession)
      .where(
        and(
          isNull(reconciliationSession.archivedAt),
          inArray(reconciliationSession.status, ["in_progress", "completed"])
        )
      );

    const [row] = await tx
      .update(reconciliationComparison)
      .set({ status: "needs_review", reviewedBy: null, reviewedAt: null, reviewNotes: null })
      .where(
        and(
          eq(reconciliationComparison.id, comparisonId),
          eq(reconciliationComparison.status, "manually_approved"),
          inArray(reconciliationComparison.sessionId, openSessions)
        )
      )
      .returning();
    if (!row) return null;

    const reopened = await tx
      .update(reconciliationReviewQueue)
      .set({ status: "pending", resolvedBy: null, resolvedAt: null, resolutionNotes: null })
      .where(eq(reconciliationReviewQueue.comparisonId, comparisonId))
      .returning({ id: reconciliationReviewQueue.id });
    if (reopened.length === 0) return row;

    const [queued] = await tx
      .update(reconciliationComparison)
      .set({ status: "sent_to_review_queue" })
      .where(eq(reconciliationComparison.id, comparisonId))
      .returning();
    return queued;
  });

  if (updated) await recalculateSessionStats(updated.sessionId);
  return updated;
}
