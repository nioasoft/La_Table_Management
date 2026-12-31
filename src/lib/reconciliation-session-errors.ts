/**
 * Why a reconciliation session could not be created, rebuilt or cloned.
 *
 * Carries a code instead of relying on the message: Drizzle puts the failed SQL
 * in `error.message`, and every insert into reconciliation_session contains
 * "archived_at" — so a run-number collision used to be reported to the user as
 * "cannot rebuild an archived session" (2026-12-31).
 */
export type SessionErrorCode = "not_found" | "archived" | "no_supplier_file" | "active_exists";

export class ReconciliationSessionError extends Error {
  constructor(
    readonly code: SessionErrorCode,
    message: string
  ) {
    super(message);
    this.name = "ReconciliationSessionError";
  }
}

export const ACTIVE_SESSION_EXISTS_MESSAGE =
  "כבר קיים סשן פתוח לספק ולתקופה האלה. רעננו את הדף כדי לעבור אליו";

const RESPONSES: Record<SessionErrorCode, { status: number; error: string }> = {
  not_found: { status: 404, error: "הסשן לא נמצא. ייתכן שנמחק, רעננו את הדף" },
  archived: { status: 409, error: "הסשן כבר הוחלף בסשן חדש יותר. רעננו את הדף כדי לעבור אליו" },
  no_supplier_file: { status: 409, error: "אין קובץ ספק זמין לבניית הסשן מחדש" },
  active_exists: { status: 409, error: ACTIVE_SESSION_EXISTS_MESSAGE },
};

/** The HTTP status and Hebrew message for a known session error; null for anything else. */
export function sessionErrorResponse(error: unknown): { status: number; error: string } | null {
  return error instanceof ReconciliationSessionError ? RESPONSES[error.code] : null;
}
