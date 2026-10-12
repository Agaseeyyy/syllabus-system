"use client";

import { type ColumnDef } from "@tanstack/react-table";
import { LayoutGrid } from "lucide-react";
import {
  Eye,
  Trash2,
  Settings2,
  Upload,
  PencilLine,
  CheckCircle2,
} from "lucide-react";
import Link from "next/link";
import { format } from "date-fns";

import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { ActionMenu } from "@/shared/components/ui/action-menu";
import type { StatusVariant } from "@/shared/components/data-display/status-badge";
import type { Template } from "@/modules/templates/types/template";

function TemplateIcon() {
  return (
    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
      <LayoutGrid className="size-5" />
    </div>
  );
}

function toStatusVariant(status: string): StatusVariant {
  const s = status.toLowerCase();
  if (s === "active") return "Active";
  if (s === "draft" || s === "inactive") return "Draft";
  if (s === "archived") return "Revision Needed";
  return "Pending Review";
}

export type TemplateColumnMode = "manage" | "use";

export type TemplateColumnHandlers = {
  onView: (template: Template) => void;
  onConfigure: (template: Template) => void;
  onReplace: (template: Template) => void;
  onDelete: (template: Template) => void;
  onPublish: (template: Template) => void;
};

export type CreateTemplateColumnsOptions = {
  mode?: TemplateColumnMode;
  /** Path template for the "Use this template" link. Must include `{id}`. */
  useHref?: string;
  isPublishing?: boolean;
};

export function getTemplateActionItems(
  template: Template,
  handlers: TemplateColumnHandlers,
  options: CreateTemplateColumnsOptions = {},
): import("@/shared/components/ui/action-menu").ActionMenuItem[] {
  const { mode = "manage", useHref } = options;

  if (mode === "use") {
    const href = useHref ? useHref.replace("{id}", template.id) : null;
    const isActive = template.status === "active";

    return [
      {
        type: "item",
        label: "Use this template",
        icon: PencilLine,
        disabled: !isActive || !href,
        title: !isActive
          ? "Only active templates can generate new syllabi."
          : undefined,
        onClick: () => {
          if (href && isActive) {
            window.location.href = href;
          }
        },
      },
    ];
  }

  return [
    {
      type: "item",
      label: "View Template",
      icon: Eye,
      onClick: () => handlers.onView(template),
    },
    {
      type: "item",
      label: "Configure Structure",
      icon: Settings2,
      onClick: () => handlers.onConfigure(template),
    },
    {
      type: "item",
      label: "Replace File",
      icon: Upload,
      onClick: () => handlers.onReplace(template),
    },
    ...(template.status !== "active" ? [{
      type: "item" as const,
      label: options.isPublishing ? "Publishing..." : "Publish template",
      icon: CheckCircle2,
      disabled: options.isPublishing || !template.structure?.compiled || template.readiness?.ready === false,
      title: !template.structure?.compiled || template.readiness?.ready === false
        ? "Save configuration and resolve its required fields before publishing."
        : undefined,
      onClick: () => handlers.onPublish(template),
    }] : []),
    { type: "separator" },
    {
      type: "item",
      label: "Delete",
      icon: Trash2,
      variant: "destructive",
      onClick: () => handlers.onDelete(template),
    },
  ];
}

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
        <div className="flex items-center gap-3 min-w-48 sm:min-w-56">
          <TemplateIcon />
          <div className="flex flex-col min-w-0">
            <span className="font-medium text-foreground leading-snug truncate">
              {row.original.name}
            </span>
            <span className="text-xs text-muted-foreground mt-0.5 truncate">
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
          {row.original.modifiedBy ? (
            <div className="text-xs text-muted-foreground mt-0.5">
              by {row.original.modifiedBy}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "STATUS",
      cell: ({ row }) => (
        <StatusBadge status={toStatusVariant(row.original.status)} />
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

          const isActive = row.original.status === "active";
          if (!isActive) {
            return (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <Button size="sm" variant="outline" disabled>
                      <PencilLine data-icon="inline-start" />
                      Use this template
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="left" sideOffset={6}>
                  Only active templates can generate new syllabi.
                </TooltipContent>
              </Tooltip>
            );
          }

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
          <div
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            data-prevent-row-click
            className="flex items-center justify-end"
          >
            <ActionMenu
              items={getTemplateActionItems(row.original, handlers, options)}
            />
          </div>
        );
      },
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
