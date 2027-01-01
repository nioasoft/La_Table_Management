import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The parser barrel brings iconv-lite's tables (~175 KB gzip) into whatever
 * page imports it. Client code imports the specific file instead, and loads
 * the parser itself with a dynamic import.
 */
describe("BKMV parser in client code", () => {
  it("is never imported through the barrel", () => {
    const files = execFileSync("git", ["ls-files", "src/app/*.tsx", "src/components/*.tsx"], {
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);
    const offenders = files.filter((file) => {
      const source = readFileSync(file, "utf8");
      return (
        /^["']use client["']/m.test(source) &&
        /^(import|\}) (?!type).*from ["']@\/lib\/(bkmvdata-parser|bkmvdata|bkmvdata\/(router|encoding|detect))["']/m.test(source)
      );
    });
    expect(files.length).toBeGreaterThan(50);
    expect(offenders).toEqual([]);
  });
});
