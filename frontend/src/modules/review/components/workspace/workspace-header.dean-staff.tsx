"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { WorkspacePanelSheet } from "@/shared/components/layouts/workspace-panel-sheet";
import { CheckCircle2, Clock, Printer } from "lucide-react";

import type { PanelContentProps } from "@/modules/review/types/workspace";
import { WorkspacePanelContent } from "./workspace-panel-content";

interface DeanStaffWorkspaceHeaderProps extends PanelContentProps {
  courseCode?: string;
  courseTitle?: string;
  status?: string;
  onPrint?: () => void;
}

export function DeanStaffWorkspaceHeader({
  courseCode,
  courseTitle,
  status,
  id,
  rejectReason,
  onRejectReasonChange,
  onPrint,
}: DeanStaffWorkspaceHeaderProps) {
  const documentTitle = [courseCode, courseTitle].filter(Boolean).join(": ");
  const isChecked = status === "Checked" || status === "CHECKED";
  const badgeLabel = isChecked ? "Checked" : "Awaiting Check";
  const BadgeIcon = isChecked ? CheckCircle2 : Clock;
  const badgeClassName = isChecked
    ? "bg-chart-2/10 border-chart-2/30 text-chart-2"
    : "bg-chart-3/10 border-chart-3/30 text-chart-3";

  return (
    <TooltipProvider>
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-4 gap-4">
      {/* Left: sidebar trigger + approval status + document title */}
      <div className="flex items-center gap-2 min-w-0">
        <SidebarTrigger className="-ml-1 shrink-0" />

        {/* Mobile panel trigger — only visible on small screens */}
        <WorkspacePanelSheet
          title="Print Panel"
          triggerAriaLabel="Open print panel"
          triggerClassName="size-7"
          contentClassName="flex flex-col"
        >
          <WorkspacePanelContent
            role="dean-staff"
            id={id}
            courseCode={courseCode}
            courseTitle={courseTitle}
            rejectReason={rejectReason}
            onRejectReasonChange={onRejectReasonChange}
          />
        </WorkspacePanelSheet>

        <Separator
          orientation="vertical"
          className="data-[orientation=vertical]:h-4 shrink-0"
        />

        <Badge
          variant="outline"
          className={`flex font-bold text-xs px-3 py-1 rounded-full shrink-0 items-center gap-1.5 whitespace-nowrap ${badgeClassName}`}
        >
          <BadgeIcon className="size-3 shrink-0" />
          {badgeLabel}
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
        <Button variant="outline" onClick={() => onPrint?.()}>
          <Printer className="size-4" />
          Print
        </Button>
      </div>
    </header>
    </TooltipProvider>
  );
}
