"use client";

import { motion } from "motion/react";
import { cardItem } from "@/lib/animations";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DataTable } from "@/components/data-table";
import { type ColumnDef } from "@tanstack/react-table";
import { IconFilter, IconRefresh } from "@tabler/icons-react";
import { ArrowRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";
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

// ─── Status config ────────────────────────────────────────────────────────────

const statusConfig: Record<ReviewQueueStatus, { className: string }> = {
  "Pending Review": {
    className: "bg-chart-3/10 border-chart-3/30 text-chart-3",
  },
  "Re-submission": {
    className: "bg-primary/10 border-primary/30 text-primary",
  },
  Escalated: {
    className: "bg-destructive/10 border-destructive/30 text-destructive",
  },
};

// ─── Column definitions ───────────────────────────────────────────────────────

const columns: ColumnDef<ReviewQueueItem>[] = [
  {
    id: "faculty",
    header: "Faculty Name",
    cell: ({ row }) => (
      <div className="flex items-center gap-3">
        <Avatar className="size-8 shrink-0">
          <AvatarFallback className="text-xs font-semibold bg-muted text-muted-foreground">
            {row.original.facultyInitials}
          </AvatarFallback>
        </Avatar>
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
    cell: ({ row }) => {
      const status = row.original.status;
      const config = statusConfig[status];
      return (
        <Badge
          variant="outline"
          className={cn("font-medium text-xs gap-1.5 whitespace-nowrap", config.className)}
        >
          <span className="size-1.5 rounded-full bg-current shrink-0" />
          {status}
        </Badge>
      );
    },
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
      <Card className="border border-border/70 bg-card/95 py-0 shadow-lg">
        <CardHeader className="border-b border-border/70 py-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-base font-semibold text-foreground">
                  Pending Approvals
                </CardTitle>
                <Badge
                  variant="outline"
                  className="rounded-full bg-chart-3/10 px-2.5 py-0.5 text-xs font-semibold text-chart-3 border-chart-3/30"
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
        </CardHeader>

        <CardContent className="p-0">
          <DataTable
            columns={columns}
            data={items}
            emptyLabel="No pending approvals."
            pageSize={5}
            animateRows
            paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t}`}
          />
        </CardContent>
      </Card>
    </motion.div>
  );
}
