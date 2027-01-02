import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import CommissionInvoicesPage from "@/app/(protected)/admin/clients/commission-invoices/page";
import ClientDocumentsPage from "@/app/(protected)/admin/clients/documents/page";

const data = vi.hoisted(() => ({
  flat: [] as unknown[],
  matrix: [] as unknown[],
  documents: [] as unknown[],
}));

const mutation = vi.hoisted(() => () => ({ mutate: vi.fn(), isPending: false }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/components/hashavshevet/send-button", () => ({ HashavshevetSendButton: () => null }));
vi.mock("@/queries/clients", () => ({
  useClients: () => ({ data: [{ id: "c1", name: "לקוח", code: "AA", isActive: true }] }),
}));
vi.mock("@/queries/franchisees", () => ({ useFranchisees: () => ({ data: [] }) }));
vi.mock("@/queries/commission-invoices", () => ({
  useInvoiceVerificationFlat: () => ({ data: data.flat, isLoading: false }),
  commissionInvoiceKeys: { all: ["commission-invoices"] },
}));
vi.mock("@/queries/client-documents", () => ({
  useDocumentTrackingMatrix: () => ({ data: data.matrix, isLoading: false, refetch: vi.fn() }),
  useDocumentPeriodSummary: () => ({ data: undefined }),
  useClientDocuments: () => ({ data: data.documents }),
  useUploadClientDocument: mutation,
  useUpdateDocumentStatus: mutation,
  useDeleteClientDocument: mutation,
}));

const list = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
const bodyRows = (html: string) =>
  html.split("<tbody").slice(1).map((part) => part.split("</tbody>")[0].match(/<tr/g)?.length ?? 0);
/** Rendered text, without tags and the direction marks Intl adds. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ");

function fill(n: number) {
  data.flat = list(n, (i) => ({
    clientId: "c1",
    clientName: "לקוח",
    clientCode: "AA",
    franchiseeId: `f${i}`,
    franchiseeName: `זכיין ${i}`,
    reportTotalAmount: 10,
    reportDocumentId: null,
    invoiceAmount: 7,
    invoiceAmountExVat: 6,
    invoiceDocumentId: `d${i}`,
    invoiceFileName: "a.pdf",
    invoiceSource: null,
    invoiceAllocationNumber: null,
    invoiceNotes: null,
    difference: 3,
    verificationStatus: i % 2 ? "matched" : "mismatch",
  }));
  data.matrix = list(n, (i) => ({
    franchiseeId: `f${i}`,
    franchiseeName: `זכיין ${i}`,
    tabitStatus: "missing",
    tabitAmount: null,
    clients: { c1: { status: "approved", documentId: `d${i}`, totalAmount: "2.5" } },
  }));
  data.documents = list(n, (i) => ({
    id: `d${i}`,
    originalFileName: `${i}.pdf`,
    documentType: "client_report",
    fileUrl: null,
    franchiseeName: `זכיין ${i}`,
    processingStatus: "approved",
    clientName: "לקוח",
    totalAmount: "2.5",
    source: "manual_upload",
  }));
}

const renderInvoices = () => renderToStaticMarkup(createElement(CommissionInvoicesPage));
const renderDocuments = () => renderToStaticMarkup(createElement(ClientDocumentsPage));

describe("long client tables", () => {
  beforeEach(() => fill(120));

  it("pages commission invoices while cards and footer cover all rows", () => {
    const html = renderInvoices();
    expect(bodyRows(html)).toEqual([50]);
    const shown = text(html);
    expect(shown).toContain('סה&quot;כ חשבוניות 120');
    expect(shown).toContain("תקין 60");
    expect(shown).toContain("חריג 60");
    const footer = text(html.split("<tfoot")[1]);
    expect(footer).toContain("1,200.00");
    expect(footer).toContain("840.00");
    expect(footer).toContain("720.00");
    expect(footer).toContain("360.00");
    expect(shown).toContain("מציג 1 עד 50 מתוך 120 רשומות");
  });

  it("pages both documents tables while the column total and counter cover all rows", () => {
    const html = renderDocuments();
    expect(bodyRows(html)).toEqual([50, 50]);
    expect(text(html.split("<tfoot")[1].split("</tfoot>")[0])).toContain("300.00");
    expect(text(html)).toContain("מסמכים אחרונים 120");
  });

  it("shows a short list in full, without page navigation", () => {
    fill(50);
    expect(bodyRows(renderInvoices())).toEqual([50]);
    expect(bodyRows(renderDocuments())).toEqual([50, 50]);
    expect(renderInvoices() + renderDocuments()).not.toContain("עמוד 1 מתוך");
  });
});
