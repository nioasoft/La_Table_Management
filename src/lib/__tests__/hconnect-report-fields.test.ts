import { describe, expect, it } from "vitest";

import { fieldNames } from "@/lib/hconnect-reports";

describe("fieldNames", () => {
  it("lists every column once, also one that only some rows have, and no values", () => {
    expect(fieldNames([{ a: "secret", b: 1 }, { a: "x", c: null }])).toEqual(["a", "b", "c"]);
  });

  it("ignores rows that are not objects", () => {
    expect(fieldNames([null, "x", 3])).toEqual([]);
  });
});
