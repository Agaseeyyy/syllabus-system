"use client";

import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Eye, Pencil, Trash2, ArchiveIcon, Share2 } from "lucide-react";
import { type ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";

import { Checkbox } from "@/shared/components/ui/checkbox";
import { ActionMenu } from "@/shared/components/ui/action-menu";
import {
  StatusBadge,
  CourseCodeBadge,
} from "@/shared/components/data-display/status-badge";
import { getOrdinalSuffix, toUiSyllabusStatus } from "@/shared/utils/utils";

import type { InstructorSyllabus } from "@/modules/syllabus/types/instructor-syllabus";

type UseSyllabiColumnsParams = {
  onDeleteClick: (id: string) => void;
  onArchiveClick: (id: string) => void;
};

export function useSyllabiColumns({
  onDeleteClick,
  onArchiveClick,
}: UseSyllabiColumnsParams): ColumnDef<InstructorSyllabus>[] {
  const router = useRouter();

  return [
    {
      id: "select",
      header: ({ table }) => (
        <div className="flex items-center justify-center">
          <Checkbox
            checked={
              table.getIsAllPageRowsSelected() ||
              (table.getIsSomePageRowsSelected() && "indeterminate")
            }
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
            aria-label="Select all"
          />
        </div>
      ),
      cell: ({ row }) => (
        <div className="flex items-center justify-center">
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label="Select row"
          />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      id: "courseCode",
      header: "COURSE CODE",
      cell: ({ row }) => (
        <CourseCodeBadge
          code={row.original.courses.courseCode}
          color="secondary"
        />
      ),
    },
    {
      id: "courseTitle",
      header: "COURSE TITLE",
      cell: ({ row }) => (
        <div className="min-w-45">
          <div className="font-medium text-foreground leading-snug">
            {row.original.courses.title}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {row.original.programs.map((p) => p.id).join(", ")} ·{" "}
            {row.original.yearLevel}
            {getOrdinalSuffix(row.original.yearLevel)} Year
            {row.original.academicYear
              ? ` · AY ${row.original.academicYear}`
              : ""}
          </div>
        </div>
      ),
    },
    {
      id: "semester",
      header: "SEMESTER",
      cell: ({ row }) => (
        <span className="text-sm text-foreground whitespace-nowrap">
          {row.original.semester}
        </span>
      ),
    },
    {
      id: "status",
      header: "STATUS",
      cell: ({ row }) => (
        <StatusBadge status={toUiSyllabusStatus(row.original.status)} />
      ),
    },
    {
      id: "lastModified",
      header: "LAST MODIFIED",
      cell: ({ row }) => (
        <div className="whitespace-nowrap">
          <div className="text-sm text-foreground">
            {format(row.original.updatedAt, "MMM d, yyyy")}
          </div>
        </div>
      ),
    },
    {
      id: "actions",
      header: "ACTIONS",
      cell: ({ row }) => {
        const uiStatus = toUiSyllabusStatus(row.original.status);
        const editable = uiStatus === "Draft" || uiStatus === "Revision Needed";
        const primaryLabel =
          uiStatus === "Draft"
            ? "Edit"
            : uiStatus === "Revision Needed"
              ? "Revise"
              : "View";

        return (
          <ActionMenu
            items={[
              {
                type: "item",
                label: primaryLabel,
                icon: editable ? Pencil : Eye,
                onClick: () =>
                  router.push(`/instructors/syllabi-list/${row.original.id}`),
              },
              row.original.status === "APPROVED"
                ? {
                    type: "item" as const,
                    label: "Copy Public Link",
                    icon: Share2,
                    onClick: async () => {
                      try {
                        const res = await fetch(
                          `/api/v1/syllabus/${row.original.id}/public-share`,
                          {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ isPublic: true }),
                          },
                        );
                        if (res.ok) {
                          const data = await res.json();
                          const token = data.resources?.publicShareToken;
                          if (token) {
                            const url = `${window.location.origin}/public/syllabus/${token}`;
                            await navigator.clipboard.writeText(url);
                            toast.success("Public share link copied to clipboard!");
                          }
                        }
                      } catch {
                        toast.error("Failed to copy public link");
                      }
                    },
                  }
                : {
                    type: "item" as const,
                    label: "Copy Public Link",
                    icon: Share2,
                    disabled: true,
                    title: "Public link sharing is available once the syllabus is approved",
                  },
              { type: "separator" },
              {
                type: "item",
                label: "Add to Repository",
                icon: ArchiveIcon,
                disabled: row.original.status !== "APPROVED",
                title:
                  row.original.status !== "APPROVED"
                    ? "Only approved syllabi can be added to the repository"
                    : undefined,
                onClick: () => onArchiveClick(row.original.id),
              },
              {
                type: "item",
                label: "Delete",
                icon: Trash2,
                variant: "destructive",
                onClick: () => onDeleteClick(row.original.id),
              },
            ]}
          />
        );
      },
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
