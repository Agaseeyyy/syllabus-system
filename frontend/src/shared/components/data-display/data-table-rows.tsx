"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { flexRender, type Row, type ColumnDef } from "@tanstack/react-table";

import {
  TableBody,
  TableCell,
  TableRow,
} from "@/shared/components/ui/table";
import {
  ContextMenu,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";
import { cn } from "@/shared/utils/utils";

interface AnimatedRowsProps<TData> {
  rows: Row<TData>[];
  emptyLabel: string;
  columnCount: number;
  onRowClick?: (row: Row<TData>, event: React.MouseEvent) => void;
  renderRowContextMenu?: (row: Row<TData>) => React.ReactNode;
}

export function DataTableAnimatedRows<TData>({
  rows,
  emptyLabel,
  columnCount,
  onRowClick,
  renderRowContextMenu,
}: AnimatedRowsProps<TData>) {
  return (
    <AnimatePresence mode="popLayout">
      {rows.length ? (
        rows.map((row, i) => {
          const rowNode = (
            <motion.tr
              key={row.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{
                duration: 0.22,
                delay: i * 0.04,
                ease: "easeOut",
              }}
              data-state={row.getIsSelected() && "selected"}
              className={cn(
                "border-b border-border hover:bg-accent/40 transition-colors",
                onRowClick && "cursor-pointer",
              )}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                if (
                  target.closest(
                    "button, a, input, [role='checkbox'], [data-prevent-row-click]"
                  )
                ) {
                  return;
                }
                onRowClick?.(row, e);
              }}
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} className="py-4">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </motion.tr>
          );

          if (renderRowContextMenu) {
            return (
              <ContextMenu key={row.id}>
                <ContextMenuTrigger asChild>{rowNode}</ContextMenuTrigger>
                {renderRowContextMenu(row)}
              </ContextMenu>
            );
          }

          return rowNode;
        })
      ) : (
        <motion.tr
          key="empty"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <TableCell
            colSpan={columnCount}
            className="h-32 text-center text-muted-foreground"
          >
            {emptyLabel}
          </TableCell>
        </motion.tr>
      )}
    </AnimatePresence>
  );
}

interface PlainRowsProps<TData> {
  rows: Row<TData>[];
  emptyLabel: string;
  columnCount: number;
  onRowClick?: (row: Row<TData>, event: React.MouseEvent) => void;
  renderRowContextMenu?: (row: Row<TData>) => React.ReactNode;
}

export function DataTablePlainRows<TData>({
  rows,
  emptyLabel,
  columnCount,
  onRowClick,
  renderRowContextMenu,
}: PlainRowsProps<TData>) {
  if (rows.length) {
    return (
      <>
        {rows.map((row) => {
          const rowNode = (
            <TableRow
              key={row.id}
              data-state={row.getIsSelected() && "selected"}
              className={cn(
                "border-border hover:bg-accent/40 transition-colors",
                onRowClick && "cursor-pointer",
              )}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                if (
                  target.closest(
                    "button, a, input, [role='checkbox'], [data-prevent-row-click]"
                  )
                ) {
                  return;
                }
                onRowClick?.(row, e);
              }}
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} className="py-4">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          );

          if (renderRowContextMenu) {
            return (
              <ContextMenu key={row.id}>
                <ContextMenuTrigger asChild>{rowNode}</ContextMenuTrigger>
                {renderRowContextMenu(row)}
              </ContextMenu>
            );
          }

          return rowNode;
        })}
      </>
    );
  }
  return (
    <TableRow>
      <TableCell
        colSpan={columnCount}
        className="h-32 text-center text-muted-foreground"
      >
        {emptyLabel}
      </TableCell>
    </TableRow>
  );
}
