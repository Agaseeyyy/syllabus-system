import type { ColumnDef } from "@tanstack/react-table";
import { Pencil } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { SortHeader } from "@/shared/components/data-display/sort-header";
import type { ProgramPlanOption } from "@/modules/courses/types/program-plan";

/** Columns the program-plans endpoint accepts in `sort`. */
export type ProgramPlanSortField = "name" | "program" | "coursesMapped";

export function getProgramPlanColumns({
  onEdit,
  sort,
  onSort,
}: {
  onEdit: (programPlan: ProgramPlanOption) => void;
  sort: string;
  onSort: (field: ProgramPlanSortField) => void;
}): ColumnDef<ProgramPlanOption>[] {
  return [
    {
      accessorKey: "name",
      header: () => (
        <SortHeader label="Course Load" field="name" sort={sort} onSort={onSort} />
      ),
      cell: ({ row }) => (
        <span className="font-semibold text-foreground transition-colors">{row.original.name}</span>
      ),
    },
    {
      id: "program",
      header: () => (
        <SortHeader label="Program" field="program" sort={sort} onSort={onSort} />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-xs font-medium">
          {row.original.program?.name ?? "N/A"}
        </span>
      ),
    },
    {
      id: "coursesMapped",
      header: () => (
        <SortHeader label="Courses Mapped" field="coursesMapped" sort={sort} onSort={onSort} />
      ),
      cell: ({ row }) => {
        const courseCount = row.original._count?.programCourses ?? 0;
        return <span className="font-mono text-foreground font-bold">{courseCount}</span>;
      },
    },
    {
      id: "status",
      header: () => <div className="text-right">Status</div>,
      cell: () => (
        <div className="text-right">
          <StatusBadge status="Active" />
        </div>
      ),
    },
    {
      id: "actions",
      header: () => <div className="text-right">Actions</div>,
      cell: ({ row }) => (
        <div className="text-right">
          <Button
            type="button"
            variant="quiet"
            size="bare"
            onClick={() => onEdit(row.original)}
            className="h-8 w-8"
            title="Edit program plan"
          >
            <Pencil className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];
}
