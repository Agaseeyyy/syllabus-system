"use client";
import * as React from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type RowSelectionState,
  type Row,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";

import { Button } from "@/shared/components/ui/button";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import {
  DataTableAnimatedRows,
  DataTablePlainRows,
} from "./data-table-rows";

// ─── Generic Base DataTable ──────────────────────────────────────────────────

export interface DataTableProps<TData> {
  /** Column definitions for react-table */
  columns: ColumnDef<TData>[];
  /** The (already-filtered) data to display */
  data: TData[];
  /** Slot rendered above the table (search bar, filters, action buttons) */
  toolbar?: React.ReactNode;
  /** Label shown in empty state */
  emptyLabel?: string;
  /** Rows per page (default 8) */
  pageSize?: number;
  /** Controlled pagination state – pass when you want to manage it externally */
  pagination?: { pageIndex: number; pageSize: number };
  /** Accepts plain state objects and react-table updater functions. */
  onPaginationChange?: React.Dispatch<
    React.SetStateAction<{ pageIndex: number; pageSize: number }>
  >;
  /** Server-driven pagination: the table stops slicing `data` (each `data`
   * array is already one page) and paging controls navigate via callbacks. */
  manualPagination?: boolean;
  /** Total row count across all pages when manualPagination is on. */
  rowCount?: number;
  /** Pagination summary text override (e.g. "Showing 1-4 of 12 templates") */
  paginationLabel?: (start: number, end: number, total: number) => string;
  /** Enable staggered motion entrance/exit animations on table rows */
  animateRows?: boolean;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: React.Dispatch<
    React.SetStateAction<RowSelectionState>
  >;
  /** Left-click handler on row (ignored if clicking interactive children) */
  onRowClick?: (row: Row<TData>, event: React.MouseEvent) => void;
  /** Right-click context menu content renderer for each row */
  renderRowContextMenu?: (row: Row<TData>) => React.ReactNode;
}

export function DataTable<TData>({
  columns,
  data,
  toolbar,
  emptyLabel = "No results found.",
  pageSize: pageSizeProp = 8,
  pagination: controlledPagination,
  onPaginationChange,
  manualPagination = false,
  rowCount,
  paginationLabel,
  animateRows = false,
  rowSelection: controlledRowSelection,
  onRowSelectionChange,
  onRowClick,
  renderRowContextMenu,
}: DataTableProps<TData>) {
  const [internalRowSelection, setInternalRowSelection] =
    React.useState<RowSelectionState>({});
  const rowSelection = controlledRowSelection ?? internalRowSelection;
  const setRowSelection = onRowSelectionChange ?? setInternalRowSelection;
  const [columnVisibility, setColumnVisibility] =
    React.useState<VisibilityState>({});
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
    [],
  );
  const [sorting, setSorting] = React.useState<SortingState>([]);

  // Allow either controlled or uncontrolled pagination
  const [internalPagination, setInternalPagination] = React.useState({
    pageIndex: 0,
    pageSize: pageSizeProp,
  });

  const pagination = controlledPagination ?? internalPagination;
  const setPagination = onPaginationChange ?? setInternalPagination;

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnVisibility,
      rowSelection,
      columnFilters,
      pagination,
    },
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: manualPagination
      ? undefined
      : getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    manualPagination,
    // In manual mode the page count comes from the server-provided total,
    // not from the length of the (already page-sized) data array.
    pageCount:
      manualPagination && rowCount !== undefined
        ? Math.max(1, Math.ceil(rowCount / pagination.pageSize))
        : undefined,
  });

  const { pageIndex, pageSize } = table.getState().pagination;
  const totalRows = manualPagination ? (rowCount ?? data.length) : data.length;
  const startRow = totalRows === 0 ? 0 : pageIndex * pageSize + 1;
  const endRow = Math.min((pageIndex + 1) * pageSize, totalRows);

  const summaryText = paginationLabel
    ? paginationLabel(startRow, endRow, totalRows)
    : `Showing ${startRow}–${endRow} of ${totalRows} results`;

  const tableRows = table.getRowModel().rows;

  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6 py-4">
      {/* ── Toolbar slot ── */}
      {toolbar && <div>{toolbar}</div>}

      {/* ── Table ── */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow
                key={headerGroup.id}
                className="bg-card hover:bg-card border-border"
              >
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className="text-xs font-semibold tracking-wider text-muted-foreground py-3 uppercase"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {animateRows ? (
              <DataTableAnimatedRows
                rows={tableRows}
                emptyLabel={emptyLabel}
                columnCount={columns.length}
                onRowClick={onRowClick}
                renderRowContextMenu={renderRowContextMenu}
              />
            ) : (
              <DataTablePlainRows
                rows={tableRows}
                emptyLabel={emptyLabel}
                columnCount={columns.length}
                onRowClick={onRowClick}
                renderRowContextMenu={renderRowContextMenu}
              />
            )}
          </TableBody>
        </Table>
      </div>

      {/* ── Pagination ── */}
      <div className="flex items-center justify-between px-1">
        <p className="text-sm text-muted-foreground">
          {summaryText.split(/(\d+)/).map((part, i) =>
            /^\d+$/.test(part) ? (
              <span key={i} className="font-medium text-foreground">
                {part}
              </span>
            ) : (
              part
            ),
          )}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
