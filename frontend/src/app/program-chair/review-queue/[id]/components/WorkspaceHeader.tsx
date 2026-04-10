"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ChevronLeftIcon,
  DownloadIcon,
  PanelLeftOpen,
  PrinterIcon,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { WorkspacePanelContent } from "./WorkspaceLeftPanel";

interface WorkspaceHeaderProps {
  courseCode?: string;
  courseTitle?: string;
  submittedBy?: string;
  draftVersion?: string;
  checkedItems: string[];
  rejectReason: string;
  onToggleItem: (id: string) => void;
  onRejectReasonChange: (value: string) => void;
}

export function WorkspaceHeader({
  courseCode = "ITE 304",
  courseTitle = "Software Engineering I",
  submittedBy = "Prof. A. Santos",
  draftVersion = "v1.2",
  checkedItems,
  rejectReason,
  onToggleItem,
  onRejectReasonChange,
}: WorkspaceHeaderProps) {
  const [zoom, setZoom] = useState(100);

  return (
    <TooltipProvider>
      <header className="sticky top-0 flex h-14 shrink-0 items-center justify-between border-b border-border/70 bg-card px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <SidebarTrigger className="-ml-1 shrink-0 text-muted-foreground hover:text-foreground" />

          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 md:hidden"
                aria-label="Open review panel"
              >
                <PanelLeftOpen />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-80 p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Review Requirements</SheetTitle>
              </SheetHeader>
              <WorkspacePanelContent
                checkedItems={checkedItems}
                rejectReason={rejectReason}
                onToggleItem={onToggleItem}
                onRejectReasonChange={onRejectReasonChange}
              />
            </SheetContent>
          </Sheet>

          <Button variant="ghost" className="shrink-0" asChild>
            <Link href="/program-chair/review-queue">
              <ChevronLeftIcon data-icon="inline-start" />
              Back
            </Link>
          </Button>

          <div className="flex min-w-0 items-center gap-2">
            <Badge
              variant="outline"
              className="hidden border-chart-3/30 bg-chart-3/10 text-chart-3 sm:inline-flex"
            >
              {courseCode}
            </Badge>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground sm:text-base">
                {courseTitle}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                Submitted by {submittedBy} • {draftVersion}
              </p>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <ButtonGroup className="hidden sm:flex">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setZoom((value) => Math.max(50, value - 10))}
              aria-label="Zoom out"
            >
              <ZoomOut />
            </Button>
            <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground">
              {zoom}%
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setZoom((value) => Math.min(200, value + 10))}
              aria-label="Zoom in"
            >
              <ZoomIn />
            </Button>
          </ButtonGroup>

          <div className="hidden items-center sm:flex">
            <Avatar className="size-7">
              <AvatarFallback className="bg-muted text-[10px] font-semibold text-muted-foreground">
                SL
              </AvatarFallback>
            </Avatar>
            <Badge className="-ml-2 rounded-full px-2">AI</Badge>
          </div>

          <Separator
            orientation="vertical"
            className="hidden data-[orientation=vertical]:h-5 sm:block"
          />

          <ButtonGroup>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Print">
                  <PrinterIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>Print</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Download">
                  <DownloadIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>Download</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Open review panel"
                >
                  <PanelLeftOpen />
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>Review Panel</TooltipContent>
            </Tooltip>
          </ButtonGroup>
        </div>
      </header>
    </TooltipProvider>
  );
}
