"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Eye, Pencil, Trash2, ArchiveIcon, Share2, GitCompare } from "lucide-react";
import { type ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";

import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import { ActionMenu } from "@/shared/components/ui/action-menu";
import {
  StatusBadge,
  CourseCodeBadge,
} from "@/shared/components/data-display/status-badge";
import { SortHeader } from "@/shared/components/data-display/sort-header";
import { getInitials } from "@/shared/utils/initials";
import { getOrdinalSuffix, toUiSyllabusStatus, cn } from "@/shared/utils/utils";

import type { InstructorSyllabus } from "@/modules/syllabus/types/instructor-syllabus";
import type { SyllabiSortField } from "@/modules/syllabus/types/syllabi-list";
import { setSyllabusPublicShare } from "@/modules/syllabus/actions/set-public-share.action";

type UseSyllabiColumnsParams = {
  currentUserId: string;
  sort: string;
  onSort: (field: SyllabiSortField) => void;
  onDeleteClick: (id: string) => void;
  onArchiveClick: (id: string) => void;
  onCompare: (syllabus: InstructorSyllabus) => void;
};

export async function copySyllabusPublicShareLink(syllabusId: string) {
  try {
    const result = await setSyllabusPublicShare(syllabusId, true);
    if (result.ok && result.token) {
      const url = `${window.location.origin}/public/syllabus/${result.token}`;
      await navigator.clipboard.writeText(url);
      toast.success("Copied public link to clipboard.");
    } else if (!result.ok) {
      toast.error(result.error || "Could not copy public link. Try again.");
    }
  } catch {
    toast.error("Could not copy public link. Try again.");
  }
}

export type SyllabusActionHandlers = {
  onEditOrView: (syllabus: InstructorSyllabus) => void;
  onView?: (syllabus: InstructorSyllabus) => void;
  onEdit?: (syllabus: InstructorSyllabus) => void;
  onCompare: (syllabus: InstructorSyllabus) => void;
  onSharePublic: (syllabus: InstructorSyllabus) => Promise<void>;
  onArchiveClick: (id: string) => void;
  onDeleteClick: (id: string) => void;
};

export function getSyllabusActionItems(
  item: InstructorSyllabus,
  handlers: SyllabusActionHandlers,
  currentUserId: string,
): import("@/shared/components/ui/action-menu").ActionMenuItem[] {
  const uiStatus = toUiSyllabusStatus(item.status);
  const isOwner = item.creatorId === currentUserId;
  const isAssigned = item.instructors.some((instructor) => instructor.id === currentUserId);
  const editable = (isOwner || isAssigned) && (uiStatus === "Draft" || uiStatus === "Revision Needed");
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
    {
      type: "item",
      label: "Compare",
      icon: GitCompare,
      onClick: () => handlers.onCompare(item),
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
  if (isOwner) {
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
        disabled: !isApproved || item.archived === true,
        title: !isApproved || item.archived === true
          ? item.archived === true
            ? "This syllabus is already in the repository."
            : "Only approved syllabi can be added to the repository."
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
  }

  return items;
}

const MAX_VISIBLE_INSTRUCTORS = 3;

function InstructorAvatarTooltip({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <span
          className={cn("inline-flex cursor-help", className)}
          tabIndex={0}
          aria-label={label}
          data-prevent-row-click
          onClick={() => setOpen(true)}
        >
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function SyllabusInstructors({
  instructors,
  currentUserId,
}: {
  instructors: InstructorSyllabus["instructors"];
  currentUserId: string;
}) {
  if (instructors.length === 0) {
    return <span className="text-xs text-muted-foreground">Unassigned</span>;
  }

  const visible = instructors.slice(0, MAX_VISIBLE_INSTRUCTORS);
  const overflow = instructors.slice(MAX_VISIBLE_INSTRUCTORS);

  return (
    <AvatarGroup className="w-fit">
      {visible.map((instructor) => (
        <InstructorAvatarTooltip
          key={instructor.id}
          label={instructor.name + (instructor.id === currentUserId ? " (you)" : "")}
          className="rounded-full ring-2 ring-background"
        >
          <Avatar size="sm">
            {instructor.image ? (
              <AvatarImage src={instructor.image} alt={instructor.name} />
            ) : null}
            <AvatarFallback>{getInitials(instructor.name)}</AvatarFallback>
          </Avatar>
        </InstructorAvatarTooltip>
      ))}
      {overflow.length > 0 ? (
        <InstructorAvatarTooltip
          label={overflow.map((instructor) => instructor.name).join(", ")}
        >
          <AvatarGroupCount>+{overflow.length}</AvatarGroupCount>
        </InstructorAvatarTooltip>
      ) : null}
    </AvatarGroup>
  );
}

export function useSyllabiColumns({
  currentUserId,
  sort,
  onSort,
  onDeleteClick,
  onArchiveClick,
  onCompare,
}: UseSyllabiColumnsParams): ColumnDef<InstructorSyllabus>[] {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();

  const handlers: SyllabusActionHandlers = {
    onView: (syllabus) => router.push(detailHref(syllabus.id)),
    onEdit: (syllabus) => router.push(detailHref(syllabus.id, { edit: true })),
    onEditOrView: (syllabus) =>
      router.push(
        detailHref(syllabus.id, {
          edit: syllabus.status === "DRAFT" || syllabus.status === "REVISION",
        }),
      ),
    onCompare,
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
            disabled={!table.getRowModel().rows.some((row) => row.getCanSelect())}
          />
        </div>
      ),
      cell: ({ row }) => (
        <div className="flex items-center justify-center">
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label="Select row"
            disabled={!row.getCanSelect()}
          />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      id: "courseCode",
      header: () => (
        <SortHeader
          label="COURSE CODE"
          field="courseCode"
          sort={sort}
          onSort={onSort}
        />
      ),
      cell: ({ row }) => (
        <CourseCodeBadge
          code={row.original.courses.courseCode}
          color="secondary"
        />
      ),
    },
    {
      id: "courseTitle",
      header: () => (
        <SortHeader
          label="COURSE TITLE"
          field="courseTitle"
          sort={sort}
          onSort={onSort}
        />
      ),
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
      id: "instructors",
      header: "INSTRUCTORS",
      cell: ({ row }) => (
        <SyllabusInstructors
          instructors={row.original.instructors}
          currentUserId={currentUserId}
        />
      ),
      enableSorting: false,
    },
    {
      id: "semester",
      header: () => (
        <SortHeader
          label="SEMESTER"
          field="semester"
          sort={sort}
          onSort={onSort}
        />
      ),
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
      header: () => (
        <SortHeader
          label="LAST MODIFIED"
          field="lastModified"
          sort={sort}
          onSort={onSort}
        />
      ),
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
        <ActionMenu items={getSyllabusActionItems(row.original, handlers, currentUserId)} />
      ),
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
