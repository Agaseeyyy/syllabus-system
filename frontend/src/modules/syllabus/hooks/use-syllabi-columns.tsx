"use client";

import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Eye, Pencil, Trash2, ArchiveIcon, Share2 } from "lucide-react";
import { type ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";

import { Checkbox } from "@/shared/components/ui/checkbox";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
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

export async function copySyllabusPublicShareLink(syllabusId: string) {
  try {
    const res = await fetch(`/api/v1/syllabus/${syllabusId}/public-share`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPublic: true }),
    });
    if (res.ok) {
      const data = await res.json();
      const token = data.resources?.publicShareToken;
      if (token) {
        const url = `${window.location.origin}/public/syllabus/${token}`;
        await navigator.clipboard.writeText(url);
        toast.success("Copied public link to clipboard.");
      }
    }
  } catch {
    toast.error("Could not copy public link. Try again.");
  }
}

export type SyllabusActionHandlers = {
  onEditOrView: (syllabus: InstructorSyllabus) => void;
  onView?: (syllabus: InstructorSyllabus) => void;
  onEdit?: (syllabus: InstructorSyllabus) => void;
  onSharePublic: (syllabus: InstructorSyllabus) => Promise<void>;
  onArchiveClick: (id: string) => void;
  onDeleteClick: (id: string) => void;
};

export function getSyllabusActionItems(
  item: InstructorSyllabus,
  handlers: SyllabusActionHandlers,
): import("@/shared/components/ui/action-menu").ActionMenuItem[] {
  const uiStatus = toUiSyllabusStatus(item.status);
  const editable = uiStatus === "Draft" || uiStatus === "Revision Needed";
  const editLabel = uiStatus === "Revision Needed" ? "Revise" : "Edit";
  const isApproved = item.status === "APPROVED";

  const items: import("@/shared/components/ui/action-menu").ActionMenuItem[] = [
    {
      type: "item",
      label: "View",
      icon: Eye,
      onClick: () =>
        (handlers.onView ?? handlers.onEditOrView)(item),
    },
  ];
  if (editable) {
    items.push({
      type: "item",
      label: editLabel,
      icon: Pencil,
      onClick: () => (handlers.onEdit ?? handlers.onEditOrView)(item),
    });
  }
  items.push(
    {
      type: "item",
      label: "Copy Public Link",
      icon: Share2,
      disabled: !isApproved,
      title: !isApproved
        ? "Public sharing is available only after syllabus approval."
        : undefined,
      onClick: () => {
        handlers.onSharePublic(item);
      },
    },
    { type: "separator" },
    {
      type: "item",
      label: "Add to Repository",
      icon: ArchiveIcon,
      disabled: !isApproved,
      title: !isApproved
        ? "Only approved syllabi can be added to the repository."
        : undefined,
      onClick: () => handlers.onArchiveClick(item.id),
    },
    {
      type: "item",
      label: "Delete",
      icon: Trash2,
      variant: "destructive",
      onClick: () => handlers.onDeleteClick(item.id),
    },
  );

  return items;
}

export function useSyllabiColumns({
  onDeleteClick,
  onArchiveClick,
}: UseSyllabiColumnsParams): ColumnDef<InstructorSyllabus>[] {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();

  const handlers: SyllabusActionHandlers = {
    onEditOrView: (syllabus) =>
      router.push(
        detailHref(syllabus.id, {
          edit: syllabus.status === "DRAFT" || syllabus.status === "REVISION",
        }),
      ),
    onSharePublic: (syllabus) => copySyllabusPublicShareLink(syllabus.id),
    onArchiveClick,
    onDeleteClick,
  };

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
      cell: ({ row }) => (
        <ActionMenu items={getSyllabusActionItems(row.original, handlers)} />
      ),
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
