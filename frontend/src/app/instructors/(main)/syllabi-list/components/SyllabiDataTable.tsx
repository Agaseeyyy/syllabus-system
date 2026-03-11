"use client";
import { useState, useMemo } from "react";
import { type ColumnDef } from "@tanstack/react-table";
import { IconSearch, IconPlus, IconUpload } from "@tabler/icons-react";
import { Eye, Pencil, FileDown, Trash2 } from "lucide-react";
import { z } from "zod";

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

// ─── Schema ──────────────────────────────────────────────────────────────────

export const schema = z.object({
  id: z.number(),
  courseCode: z.string(),
  courseTitle: z.string(),
  program: z.string(),
  year: z.string(),
  semester: z.string(),
  status: z.string(),
  lastModified: z.string(),
  modifiedBy: z.string(),
});

export type SyllabusItem = z.infer<typeof schema>;

// ─── Columns ─────────────────────────────────────────────────────────────────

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
    accessorKey: "courseCode",
    header: "COURSE CODE",
    cell: ({ row }) => (
      <CourseCodeBadge code={row.original.courseCode} color="secondary" />
    ),
  },
  {
    accessorKey: "courseTitle",
    header: "COURSE TITLE",
    cell: ({ row }) => (
      <div className="min-w-45">
        <div className="font-semibold text-foreground leading-snug">
          {row.original.courseTitle}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          {row.original.program} · {row.original.year}
        </div>
      </div>
    ),
  },
  {
    accessorKey: "semester",
    header: "SEMESTER",
    cell: ({ row }) => (
      <span className="text-sm text-foreground whitespace-nowrap">
        {row.original.semester}
      </span>
    ),
  },
  {
    accessorKey: "status",
    header: "STATUS",
    cell: ({ row }) => (
      <StatusBadge status={row.original.status as StatusVariant} />
    ),
  },
  {
    accessorKey: "lastModified",
    header: "LAST MODIFIED",
    cell: ({ row }) => (
      <div className="whitespace-nowrap">
        <div className="text-sm text-foreground">
          {row.original.lastModified}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          by {row.original.modifiedBy}
        </div>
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

// ─── SyllabiDataTable ─────────────────────────────────────────────────────────

export function SyllabiDataTable({
  data: initialData,
}: {
  data: SyllabusItem[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [ayFilter, setAyFilter] = useState("AY 2024-2025");
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 8,
  });
  const currentPath = usePathname();

  const filteredData = useMemo(() => {
    let result = initialData;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          item.courseCode.toLowerCase().includes(q) ||
          item.courseTitle.toLowerCase().includes(q),
      );
    }
    if (statusFilter !== "all") {
      result = result.filter((item) => item.status === statusFilter);
    }
    return result;
  }, [initialData, search, statusFilter]);

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    setSearch(e.target.value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3">
      {/* Search */}
      <div className="relative flex-1 min-w-50 max-w-xs">
        <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Search by code or title..."
          className="pl-9"
          value={search}
          onChange={handleSearchChange}
        />
      </div>

      {/* Academic Year filter */}
      <Select value={ayFilter} onValueChange={setAyFilter}>
        <SelectTrigger className="w-38.75">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="AY 2024-2025">AY 2024-2025</SelectItem>
          <SelectItem value="AY 2023-2024">AY 2023-2024</SelectItem>
          <SelectItem value="AY 2022-2023">AY 2022-2023</SelectItem>
        </SelectContent>
      </Select>

      {/* Status filter */}
      <Select value={statusFilter} onValueChange={handleStatusChange}>
        <SelectTrigger className="w-37">
          <SelectValue placeholder="All Statuses" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Statuses</SelectItem>
          <SelectItem value="Draft">Draft</SelectItem>
          <SelectItem value="Pending Review">Pending Review</SelectItem>
          <SelectItem value="Approved">Approved</SelectItem>
          <SelectItem value="Revision Needed">Revision Needed</SelectItem>
        </SelectContent>
      </Select>

      <div className="ml-auto flex items-center gap-2">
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
      </div>
    </div>
  );

  return (
    <DataTable
      columns={columns}
      data={filteredData}
      toolbar={toolbar}
      emptyLabel="No syllabi found."
      pagination={pagination}
      onPaginationChange={setPagination}
    />
  );
}
