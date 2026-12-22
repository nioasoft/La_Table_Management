import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Captures what each UPDATE writes; the SQL itself is checked, not the mock. */
const h = vi.hoisted(() => ({ written: null as Record<string, unknown> | null }));

vi.mock("@/db", () => ({
  database: {
    update: () => ({
      set: (values: Record<string, unknown>) => {
        h.written = values;
        return { where: () => ({ returning: async () => [{ id: "user-1", ...values }] }) };
      },
    }),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
  },
}));

import { approveUser, updateUser, updateUserRole } from "../users";

/** P&L movements include payroll: a grant given under one role must not follow the user into another. */
function expectPnlGrantDroppedOnRoleChange(role: string) {
  const permissions = h.written?.permissions;
  expect(permissions, "the update must also rewrite permissions").toBeDefined();
  const query = new PgDialect().sqlToQuery(permissions as SQL);
  expect(query.sql.replace(/\s+/g, " ").trim()).toBe(
    `CASE WHEN "user"."role" IS DISTINCT FROM $1 THEN "user"."permissions" - 'pnl' ELSE "user"."permissions" END`,
  );
  expect(query.params).toEqual([role]);
}

beforeEach(() => {
  h.written = null;
});

describe("a role change drops the saved P&L grant", () => {
  it("through updateUser (the users screen)", async () => {
    await updateUser("user-1", { role: "admin" });
    expectPnlGrantDroppedOnRoleChange("admin");
  });

  it("through updateUserRole", async () => {
    await updateUserRole("user-1", "admin");
    expectPnlGrantDroppedOnRoleChange("admin");
  });

  it("through approveUser", async () => {
    await approveUser("user-1", "admin", "super-1");
    expectPnlGrantDroppedOnRoleChange("admin");
  });

  it("leaves permissions alone when the role is not part of the update", async () => {
    await updateUser("user-1", { name: "New Name" });
    expect(h.written).not.toHaveProperty("permissions");
  });
});
