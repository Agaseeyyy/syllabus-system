"use client";

import type { ReactNode } from "react";
import { ArrowUpDown } from "lucide-react";
import type { Column } from "@tanstack/react-table";

import { Button } from "@/shared/components/ui/button";

type SortableHeaderProps<TData> = {
  column: Column<TData, unknown>;
  children: ReactNode;
};

export function SortableHeader<TData>({
  column,
  children,
}: SortableHeaderProps<TData>) {
  return (
    <Button
      variant="ghost"
      onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
      className="hover:bg-muted/50 -ml-3 text-xs font-semibold uppercase tracking-wider h-8 text-muted-foreground hover:text-foreground"
    >
      {children}
      <ArrowUpDown className="ml-1.5 size-3" />
    </Button>
  );
}
