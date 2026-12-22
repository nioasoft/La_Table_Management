import { NextResponse, type NextRequest } from "next/server";

import { getPnlCompany } from "@/data-access/pnl";
import { isAuthError, requirePnlPermission } from "@/lib/api-middleware";
import { fail, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";

import { pnlCopy } from "./copy";
import type { PnlCompany } from "./refresh";

export interface CompanyRouteContext {
  params: Promise<{ id: string }>;
}

interface CompanyCall {
  company: PnlCompany;
  userId: string;
  requestId: string;
}

/**
 * One gate for every /api/pnl/companies/[id] route: the P&L permission, then a
 * company that has a P&L report (404 otherwise), and a generic 500 with a
 * request id for anything thrown.
 */
export async function withPnlCompany(
  request: NextRequest,
  { params }: CompanyRouteContext,
  action: "view" | "edit",
  event: string,
  handle: (call: CompanyCall) => Promise<NextResponse>
): Promise<NextResponse> {
  const requestId = requestIdOf(request);
  const authResult = await requirePnlPermission(request, action);
  if (isAuthError(authResult)) return authResult;
  try {
    const { id } = await params;
    const company = await getPnlCompany(id);
    if (!company) return fail(pnlCopy.companyNotFound, 404);
    return await handle({ company, userId: authResult.user.id, requestId });
  } catch (err) {
    return serverFail(event, requestId, err);
  }
}

export const ok = (data: unknown): NextResponse => NextResponse.json({ success: true, data });
