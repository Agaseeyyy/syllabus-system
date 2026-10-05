import type { ColumnDef } from "@tanstack/react-table";
import { Pencil } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { SortHeader } from "@/shared/components/data-display/sort-header";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";
import { ApproveButton } from "./approve-button";

/** Columns the curricula endpoint accepts in `sort`. */
export type CurriculumSortField = "name" | "program" | "coursesMapped";

export function getCurriculumColumns({
  onEdit,
  sort,
  onSort,
  canApprove,
}: {
  onEdit: (curriculum: CurriculumOption) => void;
  sort: string;
  onSort: (field: CurriculumSortField) => void;
  /** PC/ADMIN viewers get an Approve action on rows still pending review. */
  canApprove?: boolean;
}): ColumnDef<CurriculumOption>[] {
  return [
    {
      accessorKey: "name",
      header: () => (
        <SortHeader label="Curriculum Name" field="name" sort={sort} onSort={onSort} />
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
        const courseCount = row.original._count?.courses ?? 0;
        return <span className="font-mono text-foreground font-bold">{courseCount}</span>;
      },
    },
    {
      id: "status",
      header: () => <div className="text-right">Status</div>,
      cell: ({ row }) => (
        <div className="text-right">
          {row.original.status === "PENDING" ? (
            <StatusBadge status="Pending Review" />
          ) : (
            <StatusBadge status="Active" />
          )}
        </div>
      ),
    },
    {
      id: "actions",
      header: () => <div className="text-right">Actions</div>,
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-1.5">
          {canApprove && row.original.status === "PENDING" ? (
            <ApproveButton
              kind="curriculum"
              id={row.original.id}
              label={row.original.name}
              display="icon"
            />
          ) : null}
          <Button
            type="button"
            variant="quiet"
            size="bare"
            onClick={() => onEdit(row.original)}
            className="h-8 w-8"
            title="Edit curriculum"
          >
            <Pencil className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];
}
