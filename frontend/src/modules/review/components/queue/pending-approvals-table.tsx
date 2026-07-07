"use client";

import { motion } from "motion/react";
import { cardItem } from "@/shared/lib/animations";
import {
  CardTitle,
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { type ColumnDef } from "@tanstack/react-table";
import { IconFilter, IconRefresh } from "@tabler/icons-react";
import { ArrowRightIcon } from "lucide-react";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import Link from "next/link";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ReviewQueueStatus =
  | "Pending Review"
  | "Re-submission"
  | "Escalated";

export interface ReviewQueueItem {
  id: string;
  facultyName: string;
  facultyPosition: string;
  facultyInitials: string;
  courseCode: string;
  courseTitle: string;
  submissionDate: string;
  submissionTime: string;
  status: ReviewQueueStatus;
}

interface PendingApprovalsTableProps {
  items?: ReviewQueueItem[];
  newCount?: number;
}

// ─── Default mock data ────────────────────────────────────────────────────────

const DEFAULT_ITEMS: ReviewQueueItem[] = [
  {
    id: "1",
    facultyName: "Dr. R. Alcantara",
    facultyPosition: "Assoc. Professor",
    facultyInitials: "RA",
    courseCode: "CS 401",
    courseTitle: "Software Engineering 2",
    submissionDate: "Oct 24, 2023",
    submissionTime: "10:45 AM",
    status: "Pending Review",
  },
  {
    id: "2",
    facultyName: "Prof. M. Cruz",
    facultyPosition: "Instructor I",
    facultyInitials: "MC",
    courseCode: "IT 102",
    courseTitle: "Computer Programming 1",
    submissionDate: "Oct 23, 2023",
    submissionTime: "04:20 PM",
    status: "Re-submission",
  },
  {
    id: "3",
    facultyName: "Prof. J. Santos",
    facultyPosition: "Asst. Professor",
    facultyInitials: "JS",
    courseCode: "CS 101",
    courseTitle: "Intro to Computing",
    submissionDate: "Oct 23, 2023",
    submissionTime: "09:15 AM",
    status: "Pending Review",
  },
  {
    id: "4",
    facultyName: "Prof. A. David",
    facultyPosition: "Instructor II",
    facultyInitials: "AD",
    courseCode: "IS 201",
    courseTitle: "Database Management",
    submissionDate: "Oct 22, 2023",
    submissionTime: "02:30 PM",
    status: "Pending Review",
  },
  {
    id: "5",
    facultyName: "Prof. G. Lim",
    facultyPosition: "Senior Lecturer",
    facultyInitials: "GL",
    courseCode: "ITE 305",
    courseTitle: "Systems Integration",
    submissionDate: "Oct 21, 2023",
    submissionTime: "11:00 AM",
    status: "Escalated",
  },
  {
    id: "6",
    facultyName: "Dr. R. Alcantara",
    facultyPosition: "Assoc. Professor",
    facultyInitials: "RA",
    courseCode: "CS 402",
    courseTitle: "Software Engineering 3",
    submissionDate: "Oct 20, 2023",
    submissionTime: "08:30 AM",
    status: "Pending Review",
  },
  {
    id: "7",
    facultyName: "Prof. M. Cruz",
    facultyPosition: "Instructor I",
    facultyInitials: "MC",
    courseCode: "IT 103",
    courseTitle: "Computer Programming 2",
    submissionDate: "Oct 19, 2023",
    submissionTime: "01:15 PM",
    status: "Re-submission",
  },
];

// ─── Column definitions ───────────────────────────────────────────────────────

const columns: ColumnDef<ReviewQueueItem>[] = [
  {
    id: "faculty",
    header: "Faculty Name",
    cell: ({ row }) => (
      <div className="flex items-center gap-3">
        <PersonAvatar
          initials={row.original.facultyInitials}
          title={row.original.facultyName}
          className="size-8 shrink-0"
        />
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground whitespace-nowrap">
            {row.original.facultyName}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.original.facultyPosition}
          </p>
        </div>
      </div>
    ),
  },
  {
    id: "course",
    header: "Course Code & Title",
    cell: ({ row }) => (
      <div>
        <p className="text-sm font-semibold text-foreground">
          {row.original.courseCode}
        </p>
        <p className="text-xs text-muted-foreground">{row.original.courseTitle}</p>
      </div>
    ),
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
  {
    id: "action",
    header: () => <span className="flex justify-end pr-2">Action</span>,
    cell: ({ row }) => (
      <div className="flex justify-end">
        <Button asChild>
          <Link href={`/program-chair/review-queue/${row.original.id}`}>
            Review
            <ArrowRightIcon className="size-3.5" />
          </Link>
        </Button>
      </div>
    ),
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

export function PendingApprovalsTable({
  items = DEFAULT_ITEMS,
  newCount = 12,
}: PendingApprovalsTableProps) {
  return (
    <motion.div
      variants={cardItem}
      whileHover={{ y: -1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-base font-semibold text-foreground">
                  Pending Approvals
                </CardTitle>
                <Badge
                  variant="outline"
                  className="rounded-full border-chart-3/30 bg-chart-3/10 px-2.5 py-0.5 text-xs font-semibold text-chart-3"
                >
                  {newCount} New
                </Badge>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="ghost" size="icon" aria-label="Filter">
                  <IconFilter />
                </Button>
                <Button variant="ghost" size="icon" aria-label="Refresh">
                  <IconRefresh />
                </Button>
              </div>
            </div>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={items}
          emptyLabel="No pending approvals."
          pageSize={5}
          animateRows
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t}`}
        />
      </DataTableCard>
    </motion.div>
  );
}
