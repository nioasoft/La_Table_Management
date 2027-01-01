import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CommissionReportDetailRow } from "@/data-access/commissions";
import {
  commissionReportDetailsQuery,
  commissionReportSummaryQuery,
  refreshCommissionReport,
  reportDetailsMatchSummary,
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

  /** The page's two queries, with the details enabled by the same rule. */
  const mountReport = (client: QueryClient, tabOpen = false) => {
    const summary = new QueryObserver<unknown>(client, commissionReportSummaryQuery("") as never);
    const sync = () => {
      const s = summary.getCurrentResult();
      details.setOptions({
        ...commissionReportDetailsQuery(""),
        enabled: view.tabOpen || (s.isSuccess && !s.isFetching),
      } as never);
    };
    const details = new QueryObserver<unknown>(client, {
      ...commissionReportDetailsQuery(""),
      enabled: tabOpen,
    } as never);
    const view = { tabOpen, summary, details, sync, stop: () => {} };
    const stops = [details.subscribe(() => {}), summary.subscribe(sync)];
    view.stop = () => stops.forEach((stop) => stop());
    return view;
  };
  const viewOf = (url: string) => new URL(url, "http://x").searchParams.get("view");

  it("loads details only after the summary, and opening the tab joins that request", async () => {
    const calls: { view: string | null; resolve: (r: Response) => void }[] = [];
    vi.stubGlobal("fetch", (url: string) =>
      new Promise<Response>((resolve) => calls.push({ view: viewOf(url), resolve }))
    );
    const view = mountReport(new QueryClient());
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.map((c) => c.view)).toEqual(["summary"]);
    calls[0].resolve(json({ report: {} }));
    await vi.waitFor(() => expect(calls.map((c) => c.view)).toEqual(["summary", "details"]));
    view.tabOpen = true;
    view.sync();
    calls[1].resolve(json({ details: ["row"] }));
    await vi.waitFor(() => expect(view.details.getCurrentResult().data).toEqual({ details: ["row"] }));
    expect(calls).toHaveLength(2);
    view.stop();
  });

  it.each([false, true])("refresh drops a details request under way (tab open: %s)", async (tabOpen) => {
    const signals: AbortSignal[] = [];
    let version = 1;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      if (viewOf(url) === "summary") return Promise.resolve(json({ version }));
      signals.push(init.signal!);
      if (version === 1) return new Promise(() => {});
      return Promise.resolve(json({ details: [version] }));
    });
    const client = new QueryClient();
    const view = mountReport(client, tabOpen);
    await vi.waitFor(() => expect(view.summary.getCurrentResult().isSuccess).toBe(true));
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    version = 2;
    await refreshCommissionReport(client, tabOpen);
    await vi.waitFor(() => expect(view.details.getCurrentResult().data).toEqual({ details: [2] }));
    expect(view.summary.getCurrentResult().data).toEqual({ version: 2 });
    expect(signals[0].aborted).toBe(true);
    expect(signals).toHaveLength(2);
    view.stop();
  });

  it("refresh reloads loaded details once, a plain reopen does not", async () => {
    const urls: (string | null)[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(viewOf(url));
      return json({ details: [] });
    });
    const client = new QueryClient();
    const view = mountReport(client);
    await vi.waitFor(() => expect(view.details.getCurrentResult().isSuccess).toBe(true));
    for (const open of [true, false, true, false]) {
      view.tabOpen = open;
      view.sync();
    }
    expect(urls).toEqual(["summary", "details"]);
    await refreshCommissionReport(client, false);
    await vi.waitFor(() => expect(urls).toEqual(["summary", "details", "summary", "details"]));
    view.stop();
  });
});

describe("reportDetailsMatchSummary", () => {
  const row = (grossAmount: string, commissionAmount: string) =>
    ({ grossAmount, commissionAmount }) as CommissionReportDetailRow;
  const summary = (totalCommissions: number, totalGrossAmount: number, totalCommissionAmount: number) =>
    ({ totalCommissions, totalGrossAmount, totalCommissionAmount }) as never;

  it("ignores float noise but not one agora or one row", () => {
    const rows = [row("0.10", "0.01"), row("0.20", "0.02"), row("-5.55", "-1.00")];
    expect(reportDetailsMatchSummary(summary(3, -5.25, -0.97), rows)).toBe(true);
    expect(reportDetailsMatchSummary(summary(3, -5.24, -0.97), rows)).toBe(false);
    expect(reportDetailsMatchSummary(summary(3, -5.25, -0.96), rows)).toBe(false);
    expect(reportDetailsMatchSummary(summary(4, -5.25, -0.97), rows)).toBe(false);
    expect(reportDetailsMatchSummary(summary(0, 0, 0), [])).toBe(true);
  });
});
