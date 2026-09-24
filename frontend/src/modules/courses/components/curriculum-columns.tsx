import type { ColumnDef } from "@tanstack/react-table";
import { Pencil } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { SortableHeader } from "@/shared/components/data-display/sortable-header";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";

export function getCurriculumColumns(
  onEdit: (curriculum: CurriculumOption) => void,
): ColumnDef<CurriculumOption>[] {
  return [
    {
      accessorKey: "name",
      header: ({ column }) => (
        <SortableHeader column={column}>Curriculum Name</SortableHeader>
      ),
      cell: ({ row }) => (
        <span className="font-semibold text-foreground transition-colors">
          {row.original.name}
        </span>
      ),
    },
    {
      id: "program",
      header: ({ column }) => (
        <SortableHeader column={column}>Program</SortableHeader>
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-xs font-medium">
          {row.original.program?.name ?? "N/A"}
        </span>
      ),
    },
    {
      id: "coursesMapped",
      header: ({ column }) => (
        <SortableHeader column={column}>Courses Mapped</SortableHeader>
      ),
      cell: ({ row }) => {
        const courseCount = row.original._count?.courses ?? 0;
        return (
          <span className="font-mono text-foreground font-bold">
            {courseCount}
          </span>
        );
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
            variant="ghost"
            size="sm"
            onClick={() => onEdit(row.original)}
            className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
            title="Edit curriculum"
          >
            <Pencil className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];
}
