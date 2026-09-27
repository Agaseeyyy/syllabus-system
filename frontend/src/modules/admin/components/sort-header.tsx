"use client";

import { ArrowUpDown } from "lucide-react";

import { cn } from "@/shared/utils/utils";

/**
 * Header button for a table whose sort is resolved on the server. The whole
 * sort state lives in the URL (`field:direction`), so this only reports which
 * column was clicked and renders the active/direction affordance. The shared
 * `SortableHeader` drives client-side `column.toggleSorting` and cannot be
 * reused here.
 *
 * Generic over the field union so each table's `onSort(field: OwnSortField)`
 * stays assignable without widening to `string`.
 */
export function SortHeader<F extends string>({
  label,
  field,
  sort,
  onSort,
  icon,
}: {
  label: string;
  field: F;
  sort?: string;
  onSort: (field: F) => void;
  icon?: React.ReactNode;
}) {
  const active = sort?.startsWith(`${field}:`);
  const direction = active ? sort?.split(":")[1] : undefined;
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className="inline-flex items-center gap-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase hover:text-foreground transition-colors"
      aria-label={`Sort by ${label}`}
    >
      <span className="inline-flex items-center gap-0.5">
        {label}
        {icon}
      </span>
      <ArrowUpDown
        className={cn("size-3.5", active ? "text-foreground" : "text-muted-foreground/60")}
      />
      {active ? (
        <span className="sr-only">
          {direction === "asc" ? "sorted ascending" : "sorted descending"}
        </span>
      ) : null}
    </button>
  );
}
