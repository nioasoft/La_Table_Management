import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UserPermissions } from "@/db/schema";

/** The real role and permission logic; only the session and the user row are faked. */
const h = vi.hoisted(() => ({
  session: { role: "super_user" as string | null, status: "active" } as { role: string | null; status: string } | null,
  row: { role: "super_user", status: "active", permissions: null } as {
    role: string | null;
    status: string;
    permissions: unknown;
  } | null,
}));

vi.mock("@/utils/auth", () => ({
  auth: {
    api: {
      getSession: async () =>
        h.session && {
          session: { id: "session-1", userId: "user-1", expiresAt: new Date(2099, 0, 1) },
          user: { id: "user-1", email: "user@example.com", name: "Test User", isAdmin: false, ...h.session },
        },
    },
  },
}));
vi.mock("@/data-access/users", () => ({ getUserById: async () => h.row }));

import { requirePnlPermission } from "@/lib/api-middleware";
import { resolveModulePermission } from "@/lib/permissions";

const full = { view: true, edit: true, create: true, delete: true, approve: true };
const viewOnly = { view: true, edit: false, create: false, delete: false, approve: false };

async function statusFor(action: "view" | "edit"): Promise<number> {
  const result = await requirePnlPermission(new NextRequest("http://localhost/api/pnl"), action);
  return result instanceof NextResponse ? result.status : 200;
}

function signInAs(role: string | null, permissions: UserPermissions | null = null) {
  h.session = { role, status: "active" };
  h.row = { role, status: "active", permissions };
}

beforeEach(() => signInAs("super_user"));

describe("requirePnlPermission", () => {
  it("lets a super user view and edit", async () => {
    expect(await statusFor("view")).toBe(200);
    expect(await statusFor("edit")).toBe(200);
  });

  it("refuses an admin who was not given the module", async () => {
    signInAs("admin");
    expect(await statusFor("view")).toBe(403);
    expect(await statusFor("edit")).toBe(403);
  });

  it("lets an admin who was given view only view", async () => {
    signInAs("admin", { pnl: viewOnly });
    expect(await statusFor("view")).toBe(200);
    expect(await statusFor("edit")).toBe(403);
  });

  it("refuses a super user whose module was switched off", async () => {
    signInAs("super_user", { pnl: { ...full, view: false, edit: false } });
    expect(await statusFor("view")).toBe(403);
  });

  it("keeps the role default for custom permissions saved before the module existed", async () => {
    signInAs("super_user", { brands: full });
    expect(await statusFor("view")).toBe(200);
    signInAs("admin", { brands: full });
    expect(await statusFor("view")).toBe(403);
  });

  it("never lets a franchisee owner into the management screens, even if granted the module", async () => {
    signInAs("franchisee_owner", { pnl: full });
    expect(await statusFor("view")).toBe(403);
  });

  it("goes by the stored role, not by the one cached in the session", async () => {
    h.session = { role: "super_user", status: "active" };
    h.row = { role: "admin", status: "active", permissions: null };
    expect(await statusFor("view")).toBe(403);
    h.row = { role: "super_user", status: "suspended", permissions: null };
    expect(await statusFor("view")).toBe(403);
  });

  it("refuses a caller with no session or no user row", async () => {
    h.row = null;
    expect(await statusFor("view")).toBe(403);
    h.session = null;
    expect(await statusFor("view")).toBe(401);
  });
});

describe("resolveModulePermission", () => {
  it("prefers what was saved for the user over the role default", () => {
    expect(resolveModulePermission("super_user", { pnl: viewOnly }, "pnl")).toEqual(viewOnly);
  });

  it("gives nothing to a user without a role", () => {
    expect(resolveModulePermission(null, null, "pnl").view).toBe(false);
  });
});
