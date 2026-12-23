/**
 * API Route Middleware Helpers
 *
 * Centralizes authentication and authorization logic for API routes.
 * Reduces code duplication across 64+ API route handlers.
 *
 * Usage:
 * ```typescript
 * export async function GET(request: NextRequest) {
 *   const authResult = await requireAdminOrSuperUser(request);
 *   if (authResult instanceof NextResponse) return authResult;
 *   const { session, user } = authResult;
 *   // ... rest of handler
 * }
 * ```
 */

import { NextRequest, NextResponse } from "next/server";
import { getUserById } from "@/data-access/users";
import type { ModulePermission, UserPermissions } from "@/db/schema";
import { resolveModulePermission } from "@/lib/permissions";
import { auth } from "@/utils/auth";

// User roles in the system
export type UserRole = "super_user" | "admin" | "franchisee_owner";

// Extended user type with role
export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole | null;
  status: string;
  isAdmin: boolean;
}

// Session with typed user
export interface AuthenticatedSession {
  session: {
    id: string;
    userId: string;
    expiresAt: Date;
  };
  user: AuthenticatedUser;
}

/**
 * Error response for unauthorized requests
 */
function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    { error: "Unauthorized", code: "UNAUTHORIZED" },
    { status: 401 }
  );
}

/**
 * Error response for forbidden requests
 */
function forbiddenResponse(): NextResponse {
  return NextResponse.json(
    { error: "Forbidden", code: "FORBIDDEN" },
    { status: 403 }
  );
}

/**
 * Get authenticated session from request
 * Returns NextResponse error if not authenticated.
 *
 * Staff only: a view-only user (franchisee_owner) or a user with no role is refused
 * here, so no route can open to them by accident. Their few routes use requirePnlViewer.
 */
export async function requireAuth(
  request: NextRequest
): Promise<AuthenticatedSession | NextResponse> {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session) {
      return unauthorizedResponse();
    }

    // Type the user with role information
    const user = session.user as AuthenticatedUser;

    // Block non-active users (pending, suspended, etc.)
    if (user.status && user.status !== "active") {
      return forbiddenResponse();
    }

    if (user.role !== "super_user" && user.role !== "admin") {
      return forbiddenResponse();
    }

    return {
      session: session.session,
      user,
    };
  } catch (error) {
    console.error("Auth error:", error);
    return unauthorizedResponse();
  }
}

/**
 * Require authentication with specific role(s)
 * Returns NextResponse error if not authenticated or not authorized
 */
export async function requireRole(
  request: NextRequest,
  allowedRoles: UserRole[]
): Promise<AuthenticatedSession | NextResponse> {
  const authResult = await requireAuth(request);

  // If auth failed, return the error response
  if (authResult instanceof NextResponse) {
    return authResult;
  }

  const { user } = authResult;

  // Check if user has one of the allowed roles
  if (!user.role || !allowedRoles.includes(user.role)) {
    return forbiddenResponse();
  }

  return authResult;
}

/**
 * Require super_user role
 */
export async function requireSuperUser(
  request: NextRequest
): Promise<AuthenticatedSession | NextResponse> {
  return requireRole(request, ["super_user"]);
}

/**
 * Require admin or super_user role
 * This is the most common authorization check in the codebase
 */
export async function requireAdminOrSuperUser(
  request: NextRequest
): Promise<AuthenticatedSession | NextResponse> {
  return requireRole(request, ["super_user", "admin"]);
}

/**
 * Require any active staff user
 */
export async function requireAnyAuthenticatedUser(
  request: NextRequest
): Promise<AuthenticatedSession | NextResponse> {
  return requireAuth(request);
}

/**
 * Require a view-only user of the P&L reports. The only gate that lets a franchisee_owner in.
 * Role and status come from the user row: the session is cached for minutes, and a
 * suspended viewer must be out at once.
 */
export async function requirePnlViewer(
  request: NextRequest
): Promise<AuthenticatedSession | NextResponse> {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return unauthorizedResponse();
    const row = await getUserById(session.user.id);
    if (!row || row.status !== "active" || row.role !== "franchisee_owner") {
      return forbiddenResponse();
    }
    return { session: session.session, user: session.user as AuthenticatedUser };
  } catch (error) {
    console.error("Auth error:", error);
    return unauthorizedResponse();
  }
}

/**
 * The caller's rights in the P&L module. Read from the user row, because the
 * session is cached for minutes and P&L movements include payroll.
 * Franchisee owners get nothing here: these rights cover every company.
 */
export async function getPnlPermission(userId: string): Promise<Pick<ModulePermission, "view" | "edit">> {
  const row = await getUserById(userId);
  if (!row || row.status !== "active" || (row.role !== "super_user" && row.role !== "admin")) {
    return { view: false, edit: false };
  }
  const { view, edit } = resolveModulePermission(row.role, row.permissions as UserPermissions | null, "pnl");
  return { view, edit };
}

/**
 * Require the P&L module permission, on top of an active session.
 * view = reports; edit = refresh and settings.
 */
export async function requirePnlPermission(
  request: NextRequest,
  action: "view" | "edit"
): Promise<AuthenticatedSession | NextResponse> {
  const authResult = await requireAuth(request);
  if (authResult instanceof NextResponse) return authResult;
  const permission = await getPnlPermission(authResult.user.id);
  return permission[action] ? authResult : forbiddenResponse();
}

/**
 * Type guard to check if result is an error response
 */
export function isAuthError(
  result: AuthenticatedSession | NextResponse
): result is NextResponse {
  return result instanceof NextResponse;
}
