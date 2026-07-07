"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { flexRender, type Row, type ColumnDef } from "@tanstack/react-table";

import {
  TableBody,
  TableCell,
  TableRow,
} from "@/shared/components/ui/table";

interface AnimatedRowsProps<TData> {
  rows: Row<TData>[];
  emptyLabel: string;
  columnCount: number;
}

export function DataTableAnimatedRows<TData>({
  rows,
  emptyLabel,
  columnCount,
}: AnimatedRowsProps<TData>) {
  return (
    <AnimatePresence mode="popLayout">
      {rows.length ? (
        rows.map((row, i) => (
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
            className="border-b border-border hover:bg-accent/40 transition-colors"
          >
            {row.getVisibleCells().map((cell) => (
              <TableCell key={cell.id} className="py-4">
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </TableCell>
            ))}
          </motion.tr>
        ))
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
}

export function DataTablePlainRows<TData>({
  rows,
  emptyLabel,
  columnCount,
}: PlainRowsProps<TData>) {
  if (rows.length) {
    return (
      <>
        {rows.map((row) => (
          <TableRow
            key={row.id}
            data-state={row.getIsSelected() && "selected"}
            className="border-border hover:bg-accent/40 transition-colors"
          >
            {row.getVisibleCells().map((cell) => (
              <TableCell key={cell.id} className="py-4">
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </TableCell>
            ))}
          </TableRow>
        ))}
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
