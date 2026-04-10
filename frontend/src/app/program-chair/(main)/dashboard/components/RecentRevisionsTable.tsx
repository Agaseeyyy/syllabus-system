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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "@/components/data-table";
import { type ColumnDef } from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import Link from "next/link";

// ─── Types ────────────────────────────────────────────────────────────────────

export type RevisionStatus = "Pending Review" | "Revision Req." | "Approved";

export interface SyllabusRevision {
  id: string;
  course: string;
  faculty: string;
  lastModified: string;
  status: RevisionStatus;
  actionLabel: string;
  actionHref: string;
}

interface RecentRevisionsTableProps {
  revisions?: SyllabusRevision[];
}

// ─── Default mock data ────────────────────────────────────────────────────────

const DEFAULT_REVISIONS: SyllabusRevision[] = [
  {
    id: "1",
    course: "CS 401 - Software Engineering 2",
    faculty: "Dr. R. Alcantara",
    lastModified: "2 hours ago",
    status: "Pending Review",
    actionLabel: "Review",
    actionHref: "/program-chair/review-queue",
  },
  {
    id: "2",
    course: "IT 102 - Computer Programming 1",
    faculty: "Prof. M. Cruz",
    lastModified: "Yesterday",
    status: "Revision Req.",
    actionLabel: "Details",
    actionHref: "/program-chair/review-queue",
  },
  {
    id: "3",
    course: "CS 101 - Intro to Computing",
    faculty: "Prof. J. Santos",
    lastModified: "Oct 24, 2023",
    status: "Approved",
    actionLabel: "View",
    actionHref: "/program-chair/repository",
  },
  {
    id: "4",
    course: "IT 201 - Data Structures",
    faculty: "Prof. G. Lim",
    lastModified: "3 days ago",
    status: "Pending Review",
    actionLabel: "Review",
    actionHref: "/program-chair/review-queue",
  },
  {
    id: "5",
    course: "CS 301 - Algorithms",
    faculty: "Dr. R. Alcantara",
    lastModified: "1 week ago",
    status: "Approved",
    actionLabel: "View",
    actionHref: "/program-chair/repository",
  },
];

// ─── Status badge config ──────────────────────────────────────────────────────

const statusConfig: Record<RevisionStatus, { className: string }> = {
  "Pending Review": {
    className: "bg-chart-3/10 border-chart-3/30 text-chart-3",
  },
  "Revision Req.": {
    className: "bg-destructive/10 border-destructive/30 text-destructive",
  },
  Approved: {
    className: "bg-chart-2/10 border-chart-2/30 text-chart-2",
  },
};

// ─── Column definitions ───────────────────────────────────────────────────────

const columns: ColumnDef<SyllabusRevision>[] = [
  {
    accessorKey: "course",
    header: "Course",
    cell: ({ row }) => (
      <span className="font-medium text-sm text-foreground truncate block max-w-55">
        {row.getValue("course")}
      </span>
    ),
  },
  {
    accessorKey: "faculty",
    header: "Faculty",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground whitespace-nowrap">
        {row.getValue("faculty")}
      </span>
    ),
  },
  {
    accessorKey: "lastModified",
    header: "Last Modified",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground whitespace-nowrap">
        {row.getValue("lastModified")}
      </span>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const status = row.getValue("status") as RevisionStatus;
      const config = statusConfig[status];
      return (
        <Badge
          variant="outline"
          className={cn("font-medium text-xs whitespace-nowrap", config.className)}
        >
          {status}
        </Badge>
      );
    },
  },
  {
    id: "action",
    header: () => <span className="flex justify-end">Action</span>,
    cell: ({ row }) => (
      <div className="flex justify-end">
        <Button variant="ghost" asChild>
          <Link href={row.original.actionHref}>{row.original.actionLabel}</Link>
        </Button>
      </div>
    ),
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

export function RecentRevisionsTable({
  revisions = DEFAULT_REVISIONS,
}: RecentRevisionsTableProps) {
  const pending = revisions.filter((r) => r.status === "Pending Review");
  const approved = revisions.filter((r) => r.status === "Approved");

  return (
    <motion.div
      variants={cardItem}
      whileHover={{ y: -1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <Card className="border border-border/70 bg-card/95 py-0 shadow-lg">
        <Tabs defaultValue="pending">
          <CardHeader className="border-b border-border/70 py-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <CardTitle className="text-base font-semibold text-foreground">
                Recent Syllabus Revisions
              </CardTitle>
              <TabsList className="h-8">
                <TabsTrigger value="pending" className="text-xs px-3">
                  Pending Review
                </TabsTrigger>
                <TabsTrigger value="approved" className="text-xs px-3">
                  Recently Approved
                </TabsTrigger>
              </TabsList>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <TabsContent value="pending" className="m-0">
              <DataTable
                columns={columns}
                data={pending}
                emptyLabel="No pending revisions."
                pageSize={5}
                animateRows
                paginationLabel={(s, e, t) =>
                  `Showing ${s}–${e} of ${t} pending`
                }
              />
            </TabsContent>

            <TabsContent value="approved" className="m-0">
              <DataTable
                columns={columns}
                data={approved}
                emptyLabel="No recently approved syllabi."
                pageSize={5}
                animateRows
                paginationLabel={(s, e, t) =>
                  `Showing ${s}–${e} of ${t} approved`
                }
              />
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>
    </motion.div>
  );
}
