"use client";
import { useState, useMemo } from "react";
import { type ColumnDef } from "@tanstack/react-table";
import { IconSearch, IconPlus, IconUpload } from "@tabler/icons-react";
import { Eye, Pencil, FileDown, Trash2 } from "lucide-react";
import { z } from "zod";
import { motion } from "motion/react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/data-table";
import { StatusBadge, CourseCodeBadge } from "@/components/status-badge";
import { ActionMenu } from "@/components/action-menu";
import type { StatusVariant } from "@/components/status-badge";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { fadeSlideUp, staggerContainer, cardItem } from "@/lib/animations";

export const schema = z.object({
  id: z.string(),
  status: z.enum(["PENDING", "DRAFT", "REVISION", "APPROVED"]),
  updatedAt: z.string(),
  academicYear: z.string(),
  semester: z.string(),
  yearLevel: z.number().int().min(1).max(5),
  programs: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
  courses: z.object({
    courseCode: z.string(),
    title: z.string(),
  }),
});

export type SyllabusItem = z.infer<typeof schema>;

function toStatusVariant(status: SyllabusItem["status"]): StatusVariant {
  const map: Record<SyllabusItem["status"], StatusVariant> = {
    DRAFT: "Draft",
    PENDING: "Pending Review",
    APPROVED: "Approved",
    REVISION: "Revision Needed",
  };
  return map[status];
}

function formatLastModified(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

const columns: ColumnDef<SyllabusItem>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <div className="flex items-center justify-center">
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && "indeterminate")
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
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
        <div className="font-semibold text-foreground leading-snug">
          {row.original.courses.title}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          {row.original.programs.map((p) => p.name).join(", ")} · Year{" "}
          {row.original.yearLevel} · AY {row.original.academicYear}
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
      <StatusBadge status={toStatusVariant(row.original.status)} />
    ),
  },
  {
    id: "lastModified",
    header: "LAST MODIFIED",
    cell: ({ row }) => (
      <div className="whitespace-nowrap">
        <div className="text-sm text-foreground">
          {formatLastModified(row.original.updatedAt)}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">by System</div>
      </div>
    ),
  },
  {
    id: "actions",
    header: "ACTIONS",
    cell: () => (
      <ActionMenu
        items={[
          { type: "item", label: "View Details", icon: Eye },
          { type: "item", label: "Edit", icon: Pencil },
          { type: "item", label: "Download PDF", icon: FileDown },
          { type: "separator" },
          {
            type: "item",
            label: "Delete",
            icon: Trash2,
            variant: "destructive",
          },
        ]}
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
];

export function SyllabiDataTable({
  data: initialData,
}: {
  data: SyllabusItem[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | SyllabusItem["status"]
  >("all");
  const [ayFilter, setAyFilter] = useState("all");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 8,
  });
  const currentPath = usePathname();

  const academicYears = useMemo(
    () => Array.from(new Set(initialData.map((item) => item.academicYear))),
    [initialData],
  );

  const filteredData = useMemo(() => {
    let result = initialData;

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          item.courses.courseCode.toLowerCase().includes(q) ||
          item.courses.title.toLowerCase().includes(q),
      );
    }

    if (statusFilter !== "all") {
      result = result.filter((item) => item.status === statusFilter);
    }

    if (ayFilter !== "all") {
      result = result.filter((item) => item.academicYear === ayFilter);
    }

    return result;
  }, [initialData, search, statusFilter, ayFilter]);

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    setSearch(e.target.value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value as "all" | SyllabusItem["status"]);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  const toolbar = (
    <motion.div
      className="flex flex-wrap items-center gap-3"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      <motion.div variants={cardItem} className="relative flex-1 min-w-50 max-w-xs">
        <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Search by code or title..."
          className="pl-9"
          value={search}
          onChange={handleSearchChange}
        />
      </motion.div>

      <motion.div variants={cardItem}>
        <Select value={ayFilter} onValueChange={setAyFilter}>
          <SelectTrigger className="w-38.75">
            <SelectValue placeholder="All A.Y." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All A.Y.</SelectItem>
            {academicYears.map((ay) => (
              <SelectItem key={ay} value={ay}>
                AY {ay}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </motion.div>

      <motion.div variants={cardItem}>
        <Select value={statusFilter} onValueChange={handleStatusChange}>
          <SelectTrigger className="w-37">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="DRAFT">Draft</SelectItem>
            <SelectItem value="PENDING">Pending Review</SelectItem>
            <SelectItem value="APPROVED">Approved</SelectItem>
            <SelectItem value="REVISION">Revision Needed</SelectItem>
          </SelectContent>
        </Select>
      </motion.div>

      <motion.div variants={cardItem} className="ml-auto flex items-center gap-2">
        <Button variant="outline" size="sm">
          <IconUpload className="size-4" />
          Import
        </Button>
        <Button size="sm" asChild>
          <Link href={`${currentPath}/create-syllabus`}>
            <IconPlus className="size-4" />
            New Syllabus
          </Link>
        </Button>
      </motion.div>
    </motion.div>
  );

  return (
    <motion.div
      variants={fadeSlideUp}
      initial="hidden"
      animate="visible"
    >
      <DataTable
        columns={columns}
        data={filteredData}
        toolbar={toolbar}
        emptyLabel="No syllabi found."
        pagination={pagination}
        onPaginationChange={setPagination}
        paginationLabel={(start, end, total) =>
          `Showing ${start}-${end} of ${total} syllabi`
        }
        animateRows
      />
    </motion.div>
  );
}
