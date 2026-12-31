import { and, eq, inArray, isNull } from "drizzle-orm";
import { database } from "@/db";
import {
  auditLog,
  reconciliationComparison,
  reconciliationReviewQueue,
  reconciliationSession,
  type ReconciliationComparison,
} from "@/db/schema";
import { recalculateSessionStats } from "@/data-access/reconciliation-v2";

type Actor = { id: string; name: string; email: string };

/**
 * Take back a manual approval: the row returns to where it was before.
 *
 * - A row approved from the review queue goes back to the queue (one queue
 *   entry per comparison, so it is reopened rather than created again).
 * - Any other row goes back to needs_review, whatever its difference.
 *
 * The reviewer stamp is cleared, so an undone row no longer counts as human
 * work that blocks an automatic rebuild; who approved it and who undid it stay
 * in the audit log. Returns null when there is nothing to undo: not manually
 * approved, or the session is archived or its file was already decided.
 *
 * The session row is locked first, so approving the file at the same moment
 * either wins (and the undo is refused) or waits and sees the open row.
 */
export async function undoManualApproval(
  comparisonId: string,
  actor: Actor
): Promise<ReconciliationComparison | null> {
  return database.transaction(async (tx) => {
    const [target] = await tx
      .select({ sessionId: reconciliationComparison.sessionId })
      .from(reconciliationComparison)
      .where(eq(reconciliationComparison.id, comparisonId));
    if (!target) return null;

    const [session] = await tx
      .select({ supplierId: reconciliationSession.supplierId })
      .from(reconciliationSession)
      .where(
        and(
          eq(reconciliationSession.id, target.sessionId),
          isNull(reconciliationSession.archivedAt),
          inArray(reconciliationSession.status, ["in_progress", "completed"])
        )
      )
      .for("update");
    if (!session) return null;

    const [before] = await tx
      .select()
      .from(reconciliationComparison)
      .where(
        and(
          eq(reconciliationComparison.id, comparisonId),
          eq(reconciliationComparison.status, "manually_approved")
        )
      )
      .for("update");
    if (!before) return null;

    const [queueItem] = await tx
      .select()
      .from(reconciliationReviewQueue)
      .where(eq(reconciliationReviewQueue.comparisonId, comparisonId))
      .for("update");
    if (queueItem) {
      await tx
        .update(reconciliationReviewQueue)
        .set({ status: "pending", resolvedBy: null, resolvedAt: null, resolutionNotes: null })
        .where(eq(reconciliationReviewQueue.id, queueItem.id));
    }

    const status = queueItem ? "sent_to_review_queue" : "needs_review";
    const [updated] = await tx
      .update(reconciliationComparison)
      .set({ status, reviewedBy: null, reviewedAt: null, reviewNotes: null })
      .where(eq(reconciliationComparison.id, comparisonId))
      .returning();

    // Filed under the supplier: the audit enum has no reconciliation entity.
    await tx.insert(auditLog).values({
      id: crypto.randomUUID(),
      userId: actor.id,
      userName: actor.name,
      userEmail: actor.email,
      action: "status_change",
      entityType: "supplier",
      entityId: session.supplierId,
      beforeValue: {
        status: before.status,
        reviewedBy: before.reviewedBy,
        reviewedAt: before.reviewedAt,
        reviewNotes: before.reviewNotes,
        resolutionNotes: queueItem?.resolutionNotes ?? null,
      },
      afterValue: { status },
      reason: "undo_manual_approval",
      metadata: {
        comparisonId,
        sessionId: before.sessionId,
        franchiseeId: before.franchiseeId,
        difference: before.difference,
      },
    });

    await recalculateSessionStats(before.sessionId, tx);
    return updated;
  });
}
