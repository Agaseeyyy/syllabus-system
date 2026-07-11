"use client";

import { type ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2 } from "lucide-react";

import { ActionMenu } from "@/shared/components/misc/action-menu";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { formatClassSummary } from "@/shared/utils/course-utils";
import type { InstructorCourse } from "@/modules/courses/types";

export type CourseColumnHandlers = {
  onEdit: (course: InstructorCourse) => void;
  onDelete: (course: InstructorCourse) => void;
};

export function createCourseColumns(
  handlers: CourseColumnHandlers,
): ColumnDef<InstructorCourse>[] {
  return [
    {
      id: "courseCode",
      header: "CODE",
      cell: ({ row }) => (
        <CourseCodeBadge code={row.original.courseCode} color="secondary" />
      ),
    },
    {
      id: "title",
      header: "COURSE",
      cell: ({ row }) => (
        <div className="flex min-w-56 max-w-md flex-col gap-0.5">
          <span className="font-semibold leading-snug text-foreground">
            {row.original.title}
          </span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.curriculum
              .map((entry) => entry.curriculum.name)
              .filter(Boolean)
              .join(", ") || "—"}
          </span>
        </div>
      ),
    },
    {
      id: "units",
      header: "UNITS",
      cell: ({ row }) => (
        <span className="tabular-nums text-foreground">
          {row.original.units}
        </span>
      ),
    },
    {
      id: "hours",
      header: "HOURS",
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {formatClassSummary(row.original.classes)}
        </span>
      ),
    },
    {
      id: "actions",
      header: () => <div className="text-right">ACTIONS</div>,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <ActionMenu
            items={[
              {
                type: "item",
                label: "Edit",
                icon: Pencil,
                onClick: () => handlers.onEdit(row.original),
              },
              { type: "separator" },
              {
                type: "item",
                label: "Delete",
                icon: Trash2,
                variant: "destructive",
                onClick: () => handlers.onDelete(row.original),
              },
            ]}
          />
        </div>
      ),
    },
  ];
}
