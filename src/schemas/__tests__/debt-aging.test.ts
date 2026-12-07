import { describe, expect, it } from "vitest";

import { paymentDaySchema } from "@/schemas/debt-aging";

describe("paymentDaySchema", () => {
  it("accepts 1–31 as a number or a form string", () => {
    expect(paymentDaySchema.parse(5)).toBe(5);
    expect(paymentDaySchema.parse(" 10 ")).toBe(10);
    expect(paymentDaySchema.parse(31)).toBe(31);
  });

  it("reads empty as no payment day (plain שוטף+30)", () => {
    expect(paymentDaySchema.parse("")).toBeNull();
    expect(paymentDaySchema.parse("  ")).toBeNull();
    expect(paymentDaySchema.parse(null)).toBeNull();
  });

  it("rejects anything that is not a whole day of the month, in Hebrew", () => {
    for (const bad of [0, 32, 5.5, "abc", "-3"]) {
      const result = paymentDaySchema.safeParse(bad);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toMatch(/יום התשלום/);
    }
  });
});
