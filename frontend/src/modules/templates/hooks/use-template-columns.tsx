"use client";

import { type ColumnDef } from "@tanstack/react-table";
import { IconLayoutGrid } from "@tabler/icons-react";
import {
  Eye,
  Copy,
  Download,
  Trash2,
  Settings2,
  Upload,
  PencilLine,
} from "lucide-react";
import Link from "next/link";
import { format } from "date-fns";

import { Button } from "@/shared/components/ui/button";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { ActionMenu } from "@/shared/components/misc/action-menu";
import type { StatusVariant } from "@/shared/components/data-display/status-badge";
import type { Template } from "@/modules/templates/types/template";

function TemplateIcon() {
  return (
    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
      <IconLayoutGrid className="size-5" />
    </div>
  );
}

function toStatusVariant(status: string): StatusVariant {
  const s = status.toLowerCase();
  if (s === "active") return "Active";
  if (s === "draft") return "Draft";
  if (s === "archived") return "Revision Needed";
  return "Pending Review";
}

export type TemplateColumnMode = "manage" | "use";

export type TemplateColumnHandlers = {
  onView: (template: Template) => void;
  onConfigure: (template: Template) => void;
  onReplace: (template: Template) => void;
  onDelete: (template: Template) => void;
};

export type CreateTemplateColumnsOptions = {
  mode?: TemplateColumnMode;
  /** Path template for the "Use this template" link. Must include `{id}`. */
  useHref?: string;
};

export function createTemplateColumns(
  handlers: TemplateColumnHandlers,
  options: CreateTemplateColumnsOptions = {},
): ColumnDef<Template>[] {
  const { mode = "manage", useHref } = options;

  return [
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
            {format(new Date(row.original.updatedAt), "MMM d, yyyy")}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">
            by {row.original.modifiedBy || "Unknown"}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "STATUS",
      cell: ({ row }) => (
        <StatusBadge
          status={toStatusVariant(row.original.status)}
          shape="pill"
        />
      ),
    },
    {
      id: "actions",
      header: "ACTIONS",
      cell: ({ row }) => {
        if (mode === "use") {
          const href = useHref
            ? useHref.replace("{id}", row.original.id)
            : null;
          if (!href) return null;
          return (
            <Button asChild size="sm">
              <Link href={href}>
                <PencilLine data-icon="inline-start" />
                Use this template
              </Link>
            </Button>
          );
        }

        return (
          <ActionMenu
            items={[
              {
                type: "item",
                label: "View Template",
                icon: Eye,
                onClick: () => handlers.onView(row.original),
              },
              {
                type: "item",
                label: "Configure Structure",
                icon: Settings2,
                onClick: () => handlers.onConfigure(row.original),
              },
              {
                type: "item",
                label: "Replace file",
                icon: Upload,
                onClick: () => handlers.onReplace(row.original),
              },
              { type: "separator" },
              { type: "item", label: "Duplicate", icon: Copy },
              { type: "item", label: "Export", icon: Download },
              { type: "separator" },
              {
                type: "item",
                label: "Delete",
                icon: Trash2,
                variant: "destructive",
                onClick: () => handlers.onDelete(row.original),
              },
            ]}
          />
        );
      },
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
