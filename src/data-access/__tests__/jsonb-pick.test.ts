import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { uploadedFile, type BkmvProcessingResult } from "@/db/schema";
import { pickJsonKeys } from "../jsonb-pick";

describe("pickJsonKeys", () => {
  const { sql, params } = new PgDialect().sqlToQuery(
    pickJsonKeys<BkmvProcessingResult, "companyId" | "matchStats">(
      uploadedFile.bkmvProcessingResult,
      ["companyId", "matchStats"]
    )
  );

  it("passes the keys as parameters", () => {
    expect(params).toEqual(["companyId", "matchStats"]);
    expect(sql).toContain("picked.key in ($1, $2)");
  });

  it("only opens JSON objects, so NULL and JSON null stay null", () => {
    expect(sql).toMatch(/^case when jsonb_typeof\(.*"bkmv_processing_result"\) = 'object' then/);
  });
});
