"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { WorkspacePanelSheet } from "@/shared/components/layouts/workspace-panel-sheet";
import { CheckCircle2 } from "lucide-react";
import { Printer } from "lucide-react";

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
  const documentTitle = `${courseCode}: ${courseTitle} — ${draftVersion}`;

  return (
    <TooltipProvider>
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
          className="bg-chart-2/10 border-chart-2/30 text-chart-2 font-bold text-xs px-3 py-1 rounded-full shrink-0 items-center gap-1.5 whitespace-nowrap hidden sm:flex"
        >
          <CheckCircle2 className="size-3 shrink-0" />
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

      <div className="flex items-center gap-1 sm:gap-2 ml-auto">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Print">
              <Printer className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent sideOffset={8}>Preview PDF</TooltipContent>
        </Tooltip>
      </div>
    </header>
    </TooltipProvider>
  );
}
