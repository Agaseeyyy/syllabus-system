import { type Dispatch, type SetStateAction } from "react";

type QueuePaginationProps = {
  manualPagination: true;
  pagination: { pageIndex: number; pageSize: number };
  onPaginationChange: Dispatch<
    SetStateAction<{ pageIndex: number; pageSize: number }>
  >;
};

/**
 * The controlled-pagination prop block for a server-paged table whose page
 * index lives in the URL query string: the queues and the catalog pages all
 * read it the same way. Spread onto the DataTable; `rowCount` and
 * `paginationLabel` stay per-table since each words its summary differently.
 */
export function queuePaginationProps(
  page: number,
  pageSize: number,
  pushHref: (overrides: Record<string, string | undefined>) => void,
): QueuePaginationProps {
  return {
    manualPagination: true,
    pagination: { pageIndex: page - 1, pageSize },
    onPaginationChange: (updater) => {
      const next =
        typeof updater === "function"
          ? updater({ pageIndex: page - 1, pageSize })
          : updater;
      pushHref({ page: String(next.pageIndex + 1) });
    },
  };
}
