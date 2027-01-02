import { useState } from "react";

import { getTablePage, TABLE_PAGE_SIZE } from "@/components/table-pager";

/**
 * Page state of one long table. A new scope (period, search, filter) starts over at
 * page 1; a refetch of the same scope keeps the page. While a row is being edited,
 * pass its index as `pinnedIndex`: the page follows that row if a refetch moves it.
 */
export function useTablePage<T>(rows: T[], scope: string, pinnedIndex = -1) {
  const [pageState, setPageState] = useState({ scope, page: 1 });

  let page = pageState.scope === scope ? pageState.page : 1;
  if (pinnedIndex >= 0) page = Math.floor(pinnedIndex / TABLE_PAGE_SIZE) + 1;
  if (pageState.scope !== scope || pageState.page !== page) setPageState({ scope, page });

  const { rows: pageRows, ...pagination } = getTablePage(rows, page);
  return {
    pageRows,
    pagination: {
      ...pagination,
      onPageChange: (nextPage: number) => setPageState({ scope, page: nextPage }),
    },
  };
}
