import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const BASE = "https://www.latable.co.il";

/** Statuses of `count` requests to one path, all from one office IP. */
async function hit(path: string, ip: string, count: number): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < count; i++) {
    const response = await proxy(
      new NextRequest(`${BASE}${path}`, { headers: { "x-forwarded-for": ip } })
    );
    statuses.push(response.status);
  }
  return statuses;
}

describe("auth rate limits for one shared IP", () => {
  it("lets a whole office load pages at once", async () => {
    const statuses = await hit("/api/auth/get-session", "10.0.0.1", 300);
    expect(statuses.filter((status) => status === 429)).toHaveLength(0);
  });

  it("still caps a flood of session reads", async () => {
    const statuses = await hit("/api/auth/get-session", "10.0.0.2", 700);
    expect(statuses.at(-1)).toBe(429);
  });

  it.each(["/api/auth/sign-in/email", "/api/auth/sign-up/email"])(
    "keeps %s at 5 attempts a minute",
    async (path) => {
      expect(await hit(path, "10.0.0.3", 6)).toEqual([200, 200, 200, 200, 200, 429]);
    }
  );

  it("does not let session reads use up or reset the sign-in limit", async () => {
    await hit("/api/auth/sign-in/email", "10.0.0.4", 5);
    await hit("/api/auth/get-session", "10.0.0.4", 50);
    expect(await hit("/api/auth/sign-in/email", "10.0.0.4", 1)).toEqual([429]);
  });
});
