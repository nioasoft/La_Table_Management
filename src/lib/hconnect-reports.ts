import { signPluginData } from "@/lib/hconnect";

/**
 * H-Connect `reports` plugin: runs a report defined in Hashavshevet and
 * returns its rows. Report definitions arrive encrypted from Hashavshevet
 * (stored in hashavshevet_report, never in code); we may only change each
 * parameter's `defVal`, picked by its `p_name`. Dates are MM/DD/YYYY.
 * Docs: docs/hashavshevet-api-guide.html, section on reports.
 */
const HCONNECT_URL = "https://ws.wizground.com/api";
export const REPORT_TIMEOUT_MS = 60_000;
const PERMISSION_ERROR = /not allowed to use reports module/i;

export type ReportParam = Readonly<Record<string, string>>;

export interface ReportDefinition {
  encryptReportData: string;
  paramsData: readonly ReportParam[];
}

export type ReportOutcome =
  | { kind: "ok"; rows: unknown[] }
  /** The company has no `reports` row in H-Connect settings (fixed in H-Connect, not here). */
  | { kind: "no_permission" }
  | { kind: "error"; message: string };

interface Credentials {
  token: string;
  station: string;
  passportId: string;
}

function readCredentials(): Credentials {
  const get = (name: string) => {
    const v = process.env[name];
    if (!v) throw new Error(`Missing env var ${name}`);
    return v;
  };
  return { token: get("HCONNECT_TOKEN"), station: get("HCONNECT_STATION"), passportId: get("HCONNECT_PASSPORT_ID") };
}

/** `__MUSTACH_P4__` for parameter 4, the name Hashavshevet gives it. */
export function reportParam(index: number): string {
  return `__MUSTACH_P${index}__`;
}

/** YYYY-MM-DD → MM/DD/YYYY, the only date format the report parameters take. */
export function toReportDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}

/** Replaces `defVal` by `p_name`; an unknown name throws instead of being ignored. */
export function applyReportParams(
  params: readonly ReportParam[],
  overrides: Readonly<Record<string, string>>
): ReportParam[] {
  const known = new Set(params.map((p) => p.p_name));
  const unknown = Object.keys(overrides).filter((k) => !known.has(k));
  if (unknown.length > 0) throw new Error(`Report has no parameter ${unknown.join(", ")}`);
  return params.map((p) => (p.p_name in overrides ? { ...p, defVal: overrides[p.p_name] } : { ...p }));
}

/** The signed pluginData string is spliced in verbatim, like buildBody in hconnect.ts. */
export function buildReportBody(
  company: string,
  def: ReportDefinition,
  overrides: Readonly<Record<string, string>>,
  creds: Credentials = readCredentials()
): string {
  const data = JSON.stringify({
    encrypt_reportData: def.encryptReportData,
    params_data: applyReportParams(def.paramsData, overrides),
  });
  return (
    `{"station":${JSON.stringify(creds.station)},"plugin":"reports",` +
    `"company":${JSON.stringify(company)},` +
    `"message":{"netPassportID":${JSON.stringify(creds.passportId)},"pluginData":${data}},` +
    `"signature":"${signPluginData(data, creds.token)}"}`
  );
}

export function classifyReportReply(httpStatus: number, text: string): ReportOutcome {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { kind: "error", message: `HTTP ${httpStatus}: ${text.slice(0, 200)}` };
  }
  const apiRes = (json as { apiRes?: { res?: unknown; data?: unknown; err?: unknown } } | null)?.apiRes;
  if (apiRes?.res === "ok" && Array.isArray(apiRes.data)) return { kind: "ok", rows: apiRes.data };
  const err = typeof apiRes?.err === "string" ? apiRes.err : JSON.stringify(json).slice(0, 200);
  if (PERMISSION_ERROR.test(err)) return { kind: "no_permission" };
  return { kind: "error", message: `HTTP ${httpStatus}: ${err}` };
}

/** Column names only, never values: shows in the log when a report's definition changed in Hashavshevet. */
export function fieldNames(rows: readonly unknown[]): string[] {
  return [...new Set(rows.flatMap((r) => (r !== null && typeof r === "object" ? Object.keys(r) : [])))];
}

export async function runReport(
  company: string,
  def: ReportDefinition,
  overrides: Readonly<Record<string, string>>,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}
): Promise<ReportOutcome> {
  const body = buildReportBody(company, def, overrides);
  const started = Date.now();
  let outcome: ReportOutcome;
  let httpStatus: number | undefined;
  try {
    const res = await (opts.fetchImpl ?? fetch)(HCONNECT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(opts.timeoutMs ?? REPORT_TIMEOUT_MS),
    });
    httpStatus = res.status;
    outcome = classifyReportReply(res.status, await res.text());
  } catch (e) {
    outcome = { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
  console.info(
    JSON.stringify({
      event: "hconnect.report",
      company,
      kind: outcome.kind,
      rows: outcome.kind === "ok" ? outcome.rows.length : undefined,
      fields: outcome.kind === "ok" ? fieldNames(outcome.rows) : undefined,
      httpStatus,
      latencyMs: Date.now() - started,
    })
  );
  return outcome;
}
