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

// ─── Schema ──────────────────────────────────────────────────────────────────

export const templateSchema = z.object({
  id: z.number(),
  templateName: z.string(),
  description: z.string(),
  lastModified: z.string(),
  modifiedBy: z.string(),
  version: z.string(),
  status: z.string(),
});

export type TemplateItem = z.infer<typeof templateSchema>;

// ─── Template Icon ────────────────────────────────────────────────────────────

function TemplateIcon() {
  return (
    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
      <IconLayoutGrid className="size-5" />
    </div>
  );
}

// ─── Columns ─────────────────────────────────────────────────────────────────

const templateColumns: ColumnDef<TemplateItem>[] = [
  {
    id: "templateName",
    accessorKey: "templateName",
    header: "TEMPLATE NAME",
    cell: ({ row }) => (
      <div className="flex items-center gap-3 min-w-56">
        <TemplateIcon />
        <div className="flex flex-col">
          <span className="font-semibold text-foreground leading-snug">
            {row.original.templateName}
          </span>
          <span className="text-xs text-muted-foreground mt-0.5">
            {row.original.description}
          </span>
        </div>
      </div>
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
    accessorKey: "version",
    header: "VER.",
    cell: ({ row }) => (
      <span className="text-sm font-mono text-foreground tracking-wide">
        {row.original.version}
      </span>
    ),
  },
  {
    accessorKey: "status",
    header: "STATUS",
    cell: ({ row }) => (
      <StatusBadge status={row.original.status as StatusVariant} shape="pill" />
    ),
  },
  {
    id: "actions",
    header: "ACTIONS",
    cell: () => (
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

  const filteredData = React.useMemo(() => {
    let result = initialData;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (item) =>
          item.templateName.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q),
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
      <div className="relative flex-1 min-w-56 max-w-sm">
        <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Search templates..."
          className="pl-9"
          value={search}
          onChange={handleSearchChange}
        />
      </div>

      {/* Status filter */}
      <Select value={statusFilter} onValueChange={handleStatusChange}>
        <SelectTrigger className="w-42 gap-2">
          <IconFilter className="size-4 text-muted-foreground shrink-0" />
          <SelectValue placeholder="Filter Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Statuses</SelectItem>
          <SelectItem value="Active">Active</SelectItem>
          <SelectItem value="Draft">Draft</SelectItem>
          <SelectItem value="Archived">Archived</SelectItem>
        </SelectContent>
      </Select>

      <div className="ml-auto flex items-center gap-2">
        <Button size="sm" asChild>
          <a href="/create-template">
            <IconPlus className="size-4" />
            New Template
          </a>
        </Button>
      </div>
    </div>
  );

  return (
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
    />
  );
}
