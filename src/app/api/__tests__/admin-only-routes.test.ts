import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * There is no user-to-franchisee link, so these routes cannot check who owns the
 * object they return. Until such a link exists they are for admins only.
 *
 * Only the session and the data layer are mocked: the role check under test is the
 * real `@/lib/api-middleware`.
 */

type Role = "super_user" | "admin" | "franchisee_owner" | null;

const h = vi.hoisted(() => ({
  role: "admin" as "super_user" | "admin" | "franchisee_owner" | null,
  settlements: {
    getSettlementPeriods: vi.fn(),
    getSettlementPeriodById: vi.fn(),
    getSettlementPeriodWithDetails: vi.fn(),
    getAllowedNextStatuses: vi.fn(),
    startProcessing: vi.fn(),
    approveSettlementWithValidation: vi.fn(),
    SETTLEMENT_STATUS_TRANSITIONS: {},
  },
  adjustments: { getAdjustmentsBySettlementPeriod: vi.fn() },
  documents: { getDocumentsByEntity: vi.fn(), getDocumentById: vi.fn() },
  storage: { readLocalFile: vi.fn() },
  classifications: { getClassifications: vi.fn(), getClassificationMap: vi.fn() },
  revenueCodes: { getFranchiseeRevenueCodesList: vi.fn(), getFranchiseeRevenueCodes: vi.fn() },
}));

vi.mock("@/utils/auth", () => ({
  auth: {
    api: {
      getSession: async () => ({
        session: { id: "session-1", userId: "user-1", expiresAt: new Date(2099, 0, 1) },
        user: {
          id: "user-1",
          email: "user@example.com",
          name: "Test User",
          role: h.role,
          status: "active",
          isAdmin: false,
        },
      }),
    },
  },
}));
// No test may reach the DB or the file storage.
vi.mock("@/data-access/settlements", () => h.settlements);
vi.mock("@/data-access/adjustments", () => h.adjustments);
vi.mock("@/data-access/documents", () => h.documents);
vi.mock("@/data-access/auditLog", () => ({ createAuditContext: () => ({}) }));
vi.mock("@/data-access/franchisee-account-classifications", () => h.classifications);
vi.mock("@/data-access/franchisee-revenue-codes", () => h.revenueCodes);
vi.mock("@/lib/storage", () => h.storage);

import { GET as listDocuments } from "@/app/api/documents/[entityType]/[entityId]/route";
import { GET as getFile } from "@/app/api/documents/files/[entityType]/[entityId]/[fileName]/route";
import { GET as getDocument } from "@/app/api/documents/item/[documentId]/route";
import { GET as getAccountClassifications } from "@/app/api/franchisees/[franchiseeId]/account-classifications/route";
import { GET as getRevenueCodes } from "@/app/api/franchisees/[franchiseeId]/revenue-codes/route";
import { GET as listAdjustments } from "@/app/api/settlements/[settlementId]/adjustments/route";
import { GET as getSettlement } from "@/app/api/settlements/[settlementId]/route";
import { GET as getStatus, POST as postStatus } from "@/app/api/settlements/[settlementId]/status/route";
import { GET as listSettlements } from "@/app/api/settlements/route";

const SETTLEMENT = { id: "set-1", status: "open" };

const request = (path: string, init?: { method: string; body: string }) =>
  new NextRequest(`http://localhost${path}`, init);
const params = <T>(value: T) => ({ params: Promise.resolve(value) });

/** Every read of the data layer, so a refused caller can be shown to have read nothing. */
const reads = () =>
  [h.settlements, h.adjustments, h.documents, h.storage, h.classifications, h.revenueCodes]
    .flatMap((module) => Object.values(module))
    .filter((value) => vi.isMockFunction(value));

beforeEach(() => {
  vi.resetAllMocks();
  h.role = "admin";
  h.settlements.getSettlementPeriods.mockResolvedValue([SETTLEMENT]);
  h.settlements.getSettlementPeriodById.mockResolvedValue(SETTLEMENT);
  h.settlements.getSettlementPeriodWithDetails.mockResolvedValue(SETTLEMENT);
  h.settlements.getAllowedNextStatuses.mockReturnValue(["processing"]);
  h.adjustments.getAdjustmentsBySettlementPeriod.mockResolvedValue([{ id: "adj-1" }]);
  h.documents.getDocumentsByEntity.mockResolvedValue([{ id: "doc-1" }]);
  h.documents.getDocumentById.mockResolvedValue({ id: "doc-1" });
  h.storage.readLocalFile.mockResolvedValue(Buffer.from("file content"));
  h.classifications.getClassifications.mockResolvedValue([{ accountKey: "100" }]);
  h.classifications.getClassificationMap.mockResolvedValue(new Map([["100", "revenue"]]));
  h.revenueCodes.getFranchiseeRevenueCodesList.mockResolvedValue(["100"]);
  h.revenueCodes.getFranchiseeRevenueCodes.mockResolvedValue([{ accountCode: "100", accountName: "Sales" }]);
});

const routes: Array<{ name: string; call: () => Promise<Response>; returns: string }> = [
  {
    name: "GET /api/settlements",
    call: () => listSettlements(request("/api/settlements")),
    returns: '"set-1"',
  },
  {
    name: "GET /api/settlements/[settlementId]",
    call: () => getSettlement(request("/api/settlements/set-1"), params({ settlementId: "set-1" })),
    returns: '"set-1"',
  },
  {
    name: "GET /api/settlements/[settlementId]?details=true",
    call: () => getSettlement(request("/api/settlements/set-1?details=true"), params({ settlementId: "set-1" })),
    returns: '"set-1"',
  },
  {
    name: "GET /api/settlements/[settlementId]/adjustments",
    call: () => listAdjustments(request("/api/settlements/set-1/adjustments"), params({ settlementId: "set-1" })),
    returns: '"adj-1"',
  },
  {
    name: "GET /api/settlements/[settlementId]/status",
    call: () => getStatus(request("/api/settlements/set-1/status"), params({ settlementId: "set-1" })),
    returns: '"currentStatus":"open"',
  },
  {
    name: "GET /api/documents/[entityType]/[entityId]",
    call: () =>
      listDocuments(
        request("/api/documents/franchisee/fr-1"),
        params({ entityType: "franchisee", entityId: "fr-1" }),
      ),
    returns: '"doc-1"',
  },
  {
    name: "GET /api/documents/files/[entityType]/[entityId]/[fileName]",
    call: () =>
      getFile(
        request("/api/documents/files/franchisee/fr-1/report.pdf"),
        params({ entityType: "franchisee", entityId: "fr-1", fileName: "report.pdf" }),
      ),
    returns: "file content",
  },
  {
    name: "GET /api/documents/item/[documentId]",
    call: () => getDocument(request("/api/documents/item/doc-1"), params({ documentId: "doc-1" })),
    returns: '"doc-1"',
  },
  {
    name: "GET /api/franchisees/[franchiseeId]/account-classifications",
    call: () =>
      getAccountClassifications(
        request("/api/franchisees/fr-1/account-classifications"),
        params({ franchiseeId: "fr-1" }),
      ),
    returns: '"accountKey":"100"',
  },
  {
    name: "GET /api/franchisees/[franchiseeId]/account-classifications?format=map",
    call: () =>
      getAccountClassifications(
        request("/api/franchisees/fr-1/account-classifications?format=map"),
        params({ franchiseeId: "fr-1" }),
      ),
    returns: '"100":"revenue"',
  },
  {
    name: "GET /api/franchisees/[franchiseeId]/revenue-codes",
    call: () => getRevenueCodes(request("/api/franchisees/fr-1/revenue-codes"), params({ franchiseeId: "fr-1" })),
    returns: '"codes":["100"]',
  },
  {
    name: "GET /api/franchisees/[franchiseeId]/revenue-codes?details=true",
    call: () =>
      getRevenueCodes(
        request("/api/franchisees/fr-1/revenue-codes?details=true"),
        params({ franchiseeId: "fr-1" }),
      ),
    returns: '"accountName":"Sales"',
  },
];

describe.each(routes)("$name", ({ call, returns }) => {
  it.each<Role>(["franchisee_owner", null])("refuses role %s with 403 and reads nothing", async (role) => {
    h.role = role;
    const res = await call();
    expect(res.status).toBe(403);
    for (const read of reads()) expect(read).not.toHaveBeenCalled();
  });

  it.each<Role>(["admin", "super_user"])("still answers role %s with the data", async (role) => {
    h.role = role;
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(returns);
  });
});

describe("POST /api/settlements/[settlementId]/status", () => {
  const post = (body: Record<string, unknown>) =>
    postStatus(
      request("/api/settlements/set-1/status", { method: "POST", body: JSON.stringify(body) }),
      params({ settlementId: "set-1" }),
    );

  it.each([
    ["an existing settlement", SETTLEMENT],
    ["a missing settlement", null],
  ])("answers a franchisee owner the same 403 for %s", async (_label, settlement) => {
    h.role = "franchisee_owner";
    h.settlements.getSettlementPeriodById.mockResolvedValue(settlement);
    for (const body of [{ action: "start_processing" }, { status: "processing" }, {}]) {
      const res = await post(body);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "Forbidden", code: "FORBIDDEN" });
    }
    expect(h.settlements.getSettlementPeriodById).not.toHaveBeenCalled();
  });

  it("still lets an admin move a settlement forward", async () => {
    h.settlements.startProcessing.mockResolvedValue({
      success: true,
      settlement: { ...SETTLEMENT, status: "processing" },
    });
    const res = await post({ action: "start_processing" });
    expect(res.status).toBe(200);
    expect((await res.json()).newStatus).toBe("processing");
  });

  it("still keeps approval for super_user only", async () => {
    const res = await post({ action: "approve" });
    expect(res.status).toBe(403);
    expect(h.settlements.approveSettlementWithValidation).not.toHaveBeenCalled();
  });
});
