import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  commissionKeys,
  commissionReportDetailsQuery,
  commissionReportSummaryQuery,
} from "@/queries/commissions";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("commission report queries", () => {
  it("keeps the filters and adds the view", async () => {
    const fetchMock = vi.fn(async (_url: string) => json({ details: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient();
    await client.fetchQuery(commissionReportSummaryQuery("status=paid&startDate=2026-10-01"));
    await client.fetchQuery(commissionReportDetailsQuery(""));
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/commissions/report?status=paid&startDate=2026-10-01&view=summary",
      "/api/commissions/report?view=details",
    ]);
  });

  it("cancels the old request and never shows its answer when the filter changes", async () => {
    const pending: Record<string, { resolve: (r: Response) => void; signal: AbortSignal }> = {};
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      new Promise<Response>((resolve) => {
        pending[url.includes("paid") ? "new" : "old"] = { resolve, signal: init.signal! };
      })
    );
    const client = new QueryClient();
    const observer = new QueryObserver(client, commissionReportDetailsQuery("status=pending"));
    const seen: unknown[] = [];
    const stop = observer.subscribe((r) => seen.push(r.data));
    await vi.waitFor(() => expect(pending.old).toBeDefined());
    observer.setOptions(commissionReportDetailsQuery("status=paid"));
    await vi.waitFor(() => expect(pending.new).toBeDefined());
    expect(pending.old.signal.aborted).toBe(true);
    expect(pending.new.signal.aborted).toBe(false);

    pending.new.resolve(json({ details: ["new"] }));
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toEqual({ details: ["new"] }));
    pending.old.resolve(json({ details: ["old"] }));
    await new Promise((r) => setTimeout(r, 20));
    expect(observer.getCurrentResult().data).toEqual({ details: ["new"] });
    expect(seen).not.toContainEqual({ details: ["old"] });
    stop();
  });

  it("gives up on a request that never answers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
      new Promise((_, reject) =>
        init.signal!.addEventListener("abort", () => reject(new DOMException("x", "AbortError")))
      )
    );
    const result = expect(
      new QueryClient().fetchQuery({ ...commissionReportSummaryQuery(""), retry: false })
    ).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(30_000);
    await result;
  });

  it("retries a dropped request once, and a rejected filter never", async () => {
    const run = async (answer: () => Promise<Response>) => {
      const fetchMock = vi.fn(answer);
      vi.stubGlobal("fetch", fetchMock);
      await new QueryClient()
        .fetchQuery({ ...commissionReportSummaryQuery(""), retryDelay: 1 })
        .catch(() => {});
      return fetchMock.mock.calls.length;
    };
    expect(await run(async () => { throw new TypeError("Failed to fetch"); })).toBe(2);
    expect(await run(async () => json({}, 500))).toBe(2);
    expect(await run(async () => json({}, 400))).toBe(1);
  });

  it("refresh reloads details the next time their tab opens, a plain reopen does not", async () => {
    const fetchMock = vi.fn(async () => json({ details: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient();
    const open = { ...commissionReportDetailsQuery(""), enabled: true };
    const closed = { ...open, enabled: false };
    const observer = new QueryObserver<unknown>(client, open as never);
    const stop = observer.subscribe(() => {});
    await vi.waitFor(() => expect(observer.getCurrentResult().isSuccess).toBe(true));
    observer.setOptions(closed as never);
    observer.setOptions(open as never);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    observer.setOptions(closed as never);
    await client.invalidateQueries({ queryKey: commissionKeys.reports() });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    observer.setOptions(open as never);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    stop();
  });
});
