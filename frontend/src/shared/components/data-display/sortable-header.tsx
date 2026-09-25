"use client";

import type { ReactNode } from "react";
import { ArrowUpDown } from "lucide-react";
import type { Column } from "@tanstack/react-table";

import { Button } from "@/shared/components/ui/button";

type SortableHeaderProps<TData> = {
  column: Column<TData, unknown>;
  children: ReactNode;
};

export function SortableHeader<TData>({ column, children }: SortableHeaderProps<TData>) {
  return (
    <Button
      variant="quiet"
      onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
      className="-ml-3 font-semibold uppercase tracking-wider"
    >
      {children}
      <ArrowUpDown className="ml-1.5 size-3" />
    </Button>
  );
}
