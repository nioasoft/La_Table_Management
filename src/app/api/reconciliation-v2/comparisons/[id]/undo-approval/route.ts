import { NextRequest, NextResponse } from "next/server";
import { requireAdminOrSuperUser, isAuthError } from "@/lib/api-middleware";
import { undoManualApproval } from "@/data-access/reconciliation-undo-approval";
import { getDatabaseError } from "@/lib/drizzle-errors";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** POST /api/reconciliation-v2/comparisons/[id]/undo-approval - take back a manual approval */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const authResult = await requireAdminOrSuperUser(request);
    if (isAuthError(authResult)) return authResult;

    const { id } = await params;
    const comparison = await undoManualApproval(id, authResult.user);
    if (!comparison) {
      return NextResponse.json(
        { error: "אי אפשר לבטל את האישור. ייתכן שהקובץ כבר אושר או שהסשן הוחלף, רעננו את הדף" },
        { status: 409 }
      );
    }
    return NextResponse.json({ success: true, comparison });
  } catch (error) {
    console.error("[undo-approval] failed:", getDatabaseError(error));
    return NextResponse.json({ error: "שגיאה בביטול האישור" }, { status: 500 });
  }
}
