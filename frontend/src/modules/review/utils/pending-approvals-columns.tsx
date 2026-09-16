import { type ColumnDef } from "@tanstack/react-table";
import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";

import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { Button } from "@/shared/components/ui/button";
import {
  StatusBadge,
  CourseCodeBadge,
} from "@/shared/components/data-display/status-badge";
import { type ReviewQueueItem } from "@/modules/review/types/queue";

export const columns: ColumnDef<ReviewQueueItem>[] = [
  {
    id: "action",
    header: "Action",
    cell: ({ row }) => (
      <div className="min-w-32">
        <Button variant="outline" asChild>
          <Link href={`/program-chair/review-queue/${row.original.id}`}>
            Review
            <ArrowRightIcon className="size-3.5" />
          </Link>
        </Button>
      </div>
    ),
  },
  {
    id: "faculty",
    header: "Faculty Name",
    cell: ({ row }) => (
      <div className="flex items-center gap-3">
        <PersonAvatar
          initials={row.original.facultyInitials}
          title={row.original.facultyName}
          src={row.original.facultyImage}
          name={row.original.facultyName}
          className="size-8 shrink-0"
        />
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground whitespace-nowrap">
            {row.original.facultyName}
          </p>
          {row.original.facultyPosition ? (
            <p className="text-xs text-muted-foreground">
              {row.original.facultyPosition}
            </p>
          ) : null}
        </div>
      </div>
    ),
  },
  {
    id: "course",
    header: "Course Code & Title",
    cell: ({ row }) => (
      <div className="min-w-0">
        <CourseCodeBadge code={row.original.courseCode} color="secondary" />
        <p className="mt-1 text-xs text-muted-foreground">
          {row.original.courseTitle}
        </p>
      </div>
    ),
  },
  {
    id: "program",
    header: "Program",
    cell: ({ row }) =>
      row.original.program ? (
        <p className="text-xs text-muted-foreground whitespace-nowrap">
          {row.original.program}
        </p>
      ) : null,
  },
  {
    id: "submissionDate",
    header: "Submission Date",
    cell: ({ row }) => (
      <div>
        <p className="text-sm text-foreground whitespace-nowrap">
          {row.original.submissionDate}
        </p>
        <p className="text-xs text-muted-foreground">{row.original.submissionTime}</p>
      </div>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];