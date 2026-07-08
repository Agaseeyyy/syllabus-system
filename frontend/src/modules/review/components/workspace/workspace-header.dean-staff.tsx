"use client";

import { useState } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { WorkspacePanelSheet } from "@/shared/components/layouts/workspace-panel-sheet";
import { IconCircleCheckFilled } from "@tabler/icons-react";
import { Printer, ZoomIn, ZoomOut } from "lucide-react";

import { DEAN_STAFF_HEADER_DEFAULTS } from "@/modules/review/lib/constants";

import type { PanelContentProps } from "@/modules/review/types/workspace";
import { WorkspacePanelContent } from "./workspace-panel-content";

interface DeanStaffWorkspaceHeaderProps extends PanelContentProps {
  courseCode?: string;
  courseTitle?: string;
  draftVersion?: string;
  status?: string;
}

export function DeanStaffWorkspaceHeader({
  courseCode = DEAN_STAFF_HEADER_DEFAULTS.courseCode,
  courseTitle = DEAN_STAFF_HEADER_DEFAULTS.courseTitle,
  draftVersion = DEAN_STAFF_HEADER_DEFAULTS.draftVersion,
  status = DEAN_STAFF_HEADER_DEFAULTS.status,
  checkedItems,
  rejectReason,
  onToggleItem,
  onRejectReasonChange,
}: DeanStaffWorkspaceHeaderProps) {
  const [zoom, setZoom] = useState(100);
  const documentTitle = `${courseCode}: ${courseTitle} — ${draftVersion}`;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-4 gap-4">
      {/* Left: sidebar trigger + approval status + document title */}
      <div className="flex items-center gap-2 min-w-0">
        <SidebarTrigger className="-ml-1 shrink-0" />

        {/* Mobile panel trigger — only visible on small screens */}
        <WorkspacePanelSheet
          title="Review Panel"
          triggerAriaLabel="Open review panel"
          triggerClassName="size-7"
          contentClassName="flex flex-col"
        >
          <WorkspacePanelContent
            role="dean-staff"
            checkedItems={checkedItems}
            rejectReason={rejectReason}
            onToggleItem={onToggleItem}
            onRejectReasonChange={onRejectReasonChange}
          />
        </WorkspacePanelSheet>

        <Separator
          orientation="vertical"
          className="data-[orientation=vertical]:h-4 shrink-0"
        />

        <Badge
          variant="outline"
          className="bg-chart-2/10 border-chart-2/30 text-chart-2 font-bold text-[11px] px-3 py-1 rounded-full shrink-0 items-center gap-1.5 whitespace-nowrap hidden sm:flex"
        >
          <IconCircleCheckFilled className="size-3 shrink-0" />
          {status}
        </Badge>

        <Separator
          orientation="vertical"
          className="data-[orientation=vertical]:h-4 shrink-0 hidden sm:block"
        />

        <span className="text-sm font-medium text-foreground truncate">
          {documentTitle}
        </span>
      </div>

      {/* Right: zoom control + preview button */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Zoom controls — hidden on very small screens */}
        <div className="hidden sm:flex items-center rounded-md border border-border bg-background overflow-hidden">
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-none border-r border-border hover:bg-accent"
            onClick={() => setZoom((z) => Math.max(50, z - 10))}
            aria-label="Zoom out"
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <span className="text-xs font-medium text-foreground w-12 text-center tabular-nums select-none px-1">
            {zoom}%
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-none border-l border-border hover:bg-accent"
            onClick={() => setZoom((z) => Math.min(200, z + 10))}
            aria-label="Zoom in"
          >
            <ZoomIn className="size-3.5" />
          </Button>
        </div>

        <Button className="gap-2 font-semibold">
          <Printer className="size-4" />
          <span className="hidden sm:inline">Preview PDF</span>
          <span className="sm:hidden">PDF</span>
        </Button>
      </div>
    </header>
  );
}
