import { NextRequest, NextResponse } from "next/server";

import { listPnlCompanies } from "@/data-access/pnl";
import { listUserCompanies, saveUserCompanies } from "@/data-access/pnl-publication";
import { isAuthError, requireSuperUser } from "@/lib/api-middleware";
import { fail, invalidBody, requestIdOf, serverFail } from "@/lib/hashavshevet/route-helpers";
import { pnlCopy } from "@/lib/pnl/copy";
import { ok } from "@/lib/pnl/route-helpers";
import { userCompaniesSchema } from "@/schemas/pnl";

interface RouteContext {
  params: Promise<{ userId: string }>;
}

/** The restaurants there are, and which of them this user may see. */
export async function GET(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const authResult = await requireSuperUser(request);
  if (isAuthError(authResult)) return authResult;
  try {
    const [companies, selected] = await Promise.all([listPnlCompanies(), listUserCompanies((await params).userId)]);
    return ok({ companies: companies.map(({ id, nameHe }) => ({ id, nameHe })), selected });
  } catch (err) {
    return serverFail("users.companies_failed", requestIdOf(request), err);
  }
}

/** Sets the restaurants a view-only user may see. */
export async function PUT(request: NextRequest, { params }: RouteContext): Promise<NextResponse> {
  const authResult = await requireSuperUser(request);
  if (isAuthError(authResult)) return authResult;
  try {
    const { userId } = await params;
    const body = userCompaniesSchema.safeParse(await request.json().catch(() => undefined));
    if (!body.success) return invalidBody(body.error);
    if (!(await saveUserCompanies(userId, body.data.companyIds, authResult.user.id))) return fail(pnlCopy.companyNotFound, 404);
    console.info(JSON.stringify({ event: "users.companies_saved", requestId: requestIdOf(request), userId, by: authResult.user.id, count: body.data.companyIds.length }));
    return ok({ selected: body.data.companyIds });
  } catch (err) {
    return serverFail("users.companies_failed", requestIdOf(request), err);
  }
}
