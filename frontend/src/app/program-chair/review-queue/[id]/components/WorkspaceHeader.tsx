"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { IconCircleCheckFilled } from "@tabler/icons-react";
import { ZoomOut, ZoomIn, Printer, PanelLeftOpen } from "lucide-react";
import { WorkspacePanelContent } from "./WorkspaceLeftPanel";

interface WorkspaceHeaderProps {
  courseCode?: string;
  courseTitle?: string;
  draftVersion?: string;
  status?: string;
  // Mobile sheet state — lifted from WorkspaceLayout
  checkedItems: string[];
  rejectReason: string;
  onToggleItem: (id: string) => void;
  onRejectReasonChange: (value: string) => void;
}

export function WorkspaceHeader({
  courseCode = "CS 302",
  courseTitle = "AI Ethics & Society",
  draftVersion = "Draft v2.4",
  status = "PC APPROVED",
  checkedItems,
  rejectReason,
  onToggleItem,
  onRejectReasonChange,
}: WorkspaceHeaderProps) {
  const [zoom, setZoom] = useState(100);
  const documentTitle = `${courseCode}: ${courseTitle} — ${draftVersion}`;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-4 gap-4">
      {/* Left: sidebar trigger + approval status + document title */}
      <div className="flex items-center gap-2 min-w-0">
        {/* App sidebar trigger (collapses the nav sidebar) */}
        <SidebarTrigger className="-ml-1 shrink-0" />

        {/* Mobile panel trigger — only visible on small screens */}
        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 shrink-0 md:hidden"
              aria-label="Open review panel"
            >
              <PanelLeftOpen className="size-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-80 p-0 flex flex-col">
            <SheetHeader className="sr-only">
              <SheetTitle>Review Panel</SheetTitle>
            </SheetHeader>
            <WorkspacePanelContent
              checkedItems={checkedItems}
              rejectReason={rejectReason}
              onToggleItem={onToggleItem}
              onRejectReasonChange={onRejectReasonChange}
            />
          </SheetContent>
        </Sheet>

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

        <Button size="sm" className="gap-2 font-semibold">
          <Printer className="size-4" />
          <span className="hidden sm:inline">Preview PDF</span>
          <span className="sm:hidden">PDF</span>
        </Button>
      </div>
    </header>
  );
}
