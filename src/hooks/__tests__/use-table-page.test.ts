import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { useTablePage } from "@/hooks/use-table-page";

const rows = Array.from({ length: 120 }, (_, i) => i);

function pageFor(pinnedIndex?: number) {
  let result: ReturnType<typeof useTablePage<number>> | undefined;
  function Probe() {
    const current = useTablePage(rows, "scope", pinnedIndex);
    result = current;
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return result!;
}

describe("useTablePage", () => {
  it("starts at page 1 and counts all rows", () => {
    const { pageRows, pagination } = pageFor();
    expect(pageRows).toEqual(rows.slice(0, 50));
    expect(pagination).toMatchObject({ page: 1, totalPages: 3, total: 120 });
  });

  it.each([
    [0, 1],
    [49, 1],
    [50, 2],
    [99, 2],
    [119, 3],
  ])("shows the page of the row being edited (index %i, page %i)", (index, page) => {
    const result = pageFor(index);
    expect(result.pagination.page).toBe(page);
    expect(result.pageRows).toContain(index);
  });
});
