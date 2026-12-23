import { NextRequest, NextResponse } from "next/server";

import { viewerCompanies } from "@/data-access/pnl-publication";
import { ok } from "@/lib/pnl/route-helpers";
import { withPnlViewer } from "@/lib/pnl/viewer-route";

/** The restaurants a view-only user was given, each with its approved months. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  return withPnlViewer(request, "pnl.viewer_companies_failed", async (userId) => ok({ companies: await viewerCompanies(userId) }));
}
