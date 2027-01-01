import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { getTablePage, TABLE_PAGE_SIZE, TablePager } from "@/components/table-pager";

const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("getTablePage", () => {
  it.each([0, 1, 49, 50, 51, 100, 1370])("shows every one of %i rows exactly once, in order", (n) => {
    const all = rows(n);
    const { totalPages } = getTablePage(all, 1);
    const seen = Array.from({ length: totalPages }, (_, i) => getTablePage(all, i + 1).rows).flat();
    expect(seen).toEqual(all);
    expect(getTablePage(all, 1).total).toBe(n);
  });

  it("falls back to the nearest page when the requested one does not exist", () => {
    expect(getTablePage(rows(101), 3).rows).toEqual([100]);
    // the only row of page 3 was removed
    expect(getTablePage(rows(100), 3)).toMatchObject({ page: 2, showingFrom: 51, showingTo: 100 });
    expect(getTablePage(rows(100), 0).page).toBe(1);
    expect(getTablePage(rows(100), -4).page).toBe(1);
    expect(getTablePage(rows(100), NaN).page).toBe(1);
    expect(getTablePage([], 7)).toMatchObject({ page: 1, totalPages: 1, rows: [], showingFrom: 0, showingTo: 0 });
  });
});

describe("TablePager", () => {
  const render = (n: number, page: number) =>
    renderToStaticMarkup(createElement(TablePager, { ...getTablePage(rows(n), page), onPageChange: vi.fn() }));

  it("is hidden when everything fits on one page", () => {
    expect(render(TABLE_PAGE_SIZE, 1)).toBe("");
  });

  it("counts all rows, not only the page", () => {
    expect(render(1370, 2)).toContain("מציג 51 עד 100 מתוך 1370 רשומות");
  });

  it("disables back on the first page and forward on the last", () => {
    expect(render(120, 1).match(/disabled=""/g)).toHaveLength(2);
    expect(render(120, 2).match(/disabled=""/g)).toBeNull();
    expect(render(120, 3).match(/disabled=""/g)).toHaveLength(2);
  });
});
