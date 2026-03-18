"use client";
import * as React from "react";
import { type ColumnDef } from "@tanstack/react-table";
import {
  IconSearch,
  IconPlus,
  IconFilter,
  IconLayoutGrid,
} from "@tabler/icons-react";
import { Eye, Pencil, Copy, Download, Trash2 } from "lucide-react";
import { z } from "zod";
import { motion } from "motion/react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { ActionMenu } from "@/components/action-menu";
import type { StatusVariant } from "@/components/status-badge";
import { fadeSlideUp, staggerContainer, cardItem } from "@/lib/animations";

// ─── Schema ───────────────────────────────────────────────────────────────────

export const templateSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  status: z.string(),
  path: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type TemplateItem = z.infer<typeof templateSchema>;

type TemplateRow = TemplateItem & {
  modifiedBy: string;
  version: string;
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function TemplateIcon() {
  return (
    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
      <IconLayoutGrid className="size-5" />
    </div>
  );
}

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function toStatusVariant(status: string): StatusVariant {
  const s = status.toLowerCase();
  if (s === "active") return "Active";
  if (s === "draft") return "Draft";
  if (s === "archived") return "Revision Needed";
  return "Pending Review";
}



const templateColumns: ColumnDef<TemplateRow>[] = [
  {
    id: "templateName",
    accessorKey: "name",
    header: "TEMPLATE NAME",
    cell: ({ row }) => (
      <div className="flex items-center gap-3 min-w-56">
        <TemplateIcon />
        <div className="flex flex-col">
          <span className="font-semibold text-foreground leading-snug">
            {row.original.name}
          </span>
          <span className="text-xs text-muted-foreground mt-0.5">
            {row.original.description || "No description provided"}
          </span>
        </div>
      </div>
    ),
  },
  {
    accessorKey: "updatedAt",
    header: "LAST MODIFIED",
    cell: ({ row }) => (
      <div className="whitespace-nowrap">
        <div className="text-sm text-foreground">
          {formatDate(row.original.updatedAt)}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          by {row.original.modifiedBy}
        </div>
      </div>
    ),
  },
  {
    accessorKey: "status",
    header: "STATUS",
    cell: ({ row }) => (
      <StatusBadge status={toStatusVariant(row.original.status)} shape="pill" />
    ),
  },
  {
    id: "actions",
    header: "ACTIONS",
    cell: ({ row }) => (
      <ActionMenu
        items={[
          { type: "item", label: "View Template", icon: Eye },
          { type: "item", label: "Edit Template", icon: Pencil },
          { type: "item", label: "Duplicate", icon: Copy },
          { type: "item", label: "Export", icon: Download },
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

// ─── TemplateDataTable ────────────────────────────────────────────────────────

export function TemplateDataTable({
  data: initialData,
}: {
  data: TemplateItem[];
}) {
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [pagination, setPagination] = React.useState({
    pageIndex: 0,
    pageSize: 4,
  });

  const rows = React.useMemo<TemplateRow[]>(
    () =>
      initialData.map((item) => ({
        ...item,
        modifiedBy: "System",
        version: "v1.0",
      })),
    [initialData],
  );

  const filteredData = React.useMemo(() => {
    let result = rows;

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.description ?? "").toLowerCase().includes(q),
      );
    }

    if (statusFilter !== "all") {
      result = result.filter(
        (item) => item.status.toLowerCase() === statusFilter.toLowerCase(),
      );
    }

    return result;
  }, [rows, search, statusFilter]);

  function handleSearchChange(e: React.ChangeEvent<HTMLInputElement>) {
    setSearch(e.target.value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  function handleStatusChange(value: string) {
    setStatusFilter(value);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  const toolbar = (
    <motion.div
      className="flex flex-wrap items-center gap-3"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      <motion.div variants={cardItem} className="relative flex-1 min-w-56 max-w-sm">
        <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Search templates..."
          className="pl-9"
          value={search}
          onChange={handleSearchChange}
        />
      </motion.div>

      <motion.div variants={cardItem}>
        <Select value={statusFilter} onValueChange={handleStatusChange}>
          <SelectTrigger className="w-42 gap-2">
            <IconFilter className="size-4 text-muted-foreground shrink-0" />
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
      </motion.div>

      <motion.div variants={cardItem} className="ml-auto flex items-center gap-2">
        <Button size="sm" asChild>
          <a href="/create-template">
            <IconPlus className="size-4" />
            New Template
          </a>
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
        columns={templateColumns}
        data={filteredData}
        toolbar={toolbar}
        emptyLabel="No templates found."
        pagination={pagination}
        onPaginationChange={setPagination}
        paginationLabel={(start, end, total) =>
          `Showing ${start}-${end} of ${total} templates`
        }
        animateRows
      />
    </motion.div>
  );
}
