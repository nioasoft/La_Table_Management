import { describe, expect, it } from "vitest";

import { shortCompanyName } from "@/lib/debt-aging/copy";

describe("shortCompanyName", () => {
  it("drops the legal suffixes the screen has no room for", () => {
    expect(shortCompanyName('ש.מ מינה טומאי (ניהול מותג) בע"מ')).toBe("מינה טומאי");
    expect(shortCompanyName('ויני (ניהול מותג) בע"מ')).toBe("ויני");
    expect(shortCompanyName('קינג קונג (ניהול מותג) בע"מ')).toBe("קינג קונג");
    expect(shortCompanyName("קינג קונג (ניהול מותג) בע״מ")).toBe("קינג קונג");
  });

  it("leaves a name without those parts alone", () => {
    expect(shortCompanyName("פט ויני")).toBe("פט ויני");
  });
});
