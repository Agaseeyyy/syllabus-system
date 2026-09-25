export type PaginationWindow<T> = {
  totalRows: number;
  pageCount: number;
  startRow: number;
  endRow: number;
  pageRows: T[];
};

/** Slice a list into the one-based page window shown by the card grid and the list footer. */
export function paginateRows<T>(
  rows: T[],
  pageIndex: number,
  pageSize: number,
): PaginationWindow<T> {
  const totalRows = rows.length;
  const startRow = pageIndex * pageSize + 1;
  const endRow = Math.min((pageIndex + 1) * pageSize, totalRows);
  return {
    totalRows,
    pageCount: Math.max(1, Math.ceil(totalRows / pageSize)),
    startRow,
    endRow,
    pageRows: rows.slice(startRow - 1, endRow),
  };
}
