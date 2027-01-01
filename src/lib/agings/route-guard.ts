import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";

import { isAuthError, requireAdminOrSuperUser, requireSuperUser } from "@/lib/api-middleware";
import { copy } from "@/lib/hashavshevet/copy";
import { fail, invalidBody } from "@/lib/hashavshevet/route-helpers";

/** Turning emails on is a super user's call, as in the commission aging. */
export async function parseAgingPatch<S extends z.ZodType>(
  request: NextRequest,
  schema: S
): Promise<{ data: z.output<S>; userId: string } | NextResponse> {
  const body: unknown = await request.json().catch(() => undefined);
  const turnsSending = typeof body === "object" && body !== null && "sendingEnabled" in body;
  const authResult = await (turnsSending ? requireSuperUser(request) : requireAdminOrSuperUser(request));
  if (isAuthError(authResult)) return authResult;
  const parsed = schema.safeParse(body);
  if (!parsed.success) return invalidBody(parsed.error);
  return { data: parsed.data, userId: authResult.user.id };
}

export const unknownKind = (): NextResponse => fail(copy.invalidRequest, 404);
