import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/data-access/agings", () => ({}));
import { effectiveSettings, withReportEmail } from "../overview";

afterEach(() => vi.unstubAllEnvs());

const company = (reportEmail: string | null) => ({ companyId: "a", nameHe: "אלפא", sendingEnabled: false, reportEmail, syncedAt: null, syncError: null });

it("uses the company's own address first, then the shared one", () => {
  vi.stubEnv("SUPPLIER_REPORT_TO", "books@example.com");
  expect(withReportEmail([company(null), company("own@example.com")]).map((c) => c.reportEmail)).toEqual(["books@example.com", "own@example.com"]);
  vi.stubEnv("SUPPLIER_REPORT_TO", "");
  expect(withReportEmail([company(null)])[0].reportEmail).toBeNull();
});

it("sends the intercompany alert to its own address, to Reut while there is none, and to nobody when cleared", () => {
  const saved = {
    sendingEnabled: false,
    reportTo: null,
    reportCc: null,
    monthDay: 17,
    supplierRule: "previous_month" as const,
    supplierPaymentDay: 5,
  };
  vi.stubEnv("DEBT_ESCALATION_TO", "reut@example.com");
  vi.stubEnv("INTERCOMPANY_REPORT_TO", "");
  expect(effectiveSettings("intercompany", saved).to).toEqual(["reut@example.com"]);
  vi.stubEnv("INTERCOMPANY_REPORT_TO", "office@example.com");
  expect(effectiveSettings("intercompany", saved).to).toEqual(["office@example.com"]);
  expect(effectiveSettings("intercompany", { ...saved, reportTo: "" }).to).toEqual([]);
  expect(effectiveSettings("suppliers", saved)).toMatchObject({ to: [], cc: ["reut@example.com"] });
});
