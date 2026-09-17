"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import { WorkspacePanelSheet } from "@/shared/components/layouts/workspace-panel-sheet";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import {
  CheckCircle2,
  ChevronLeftIcon,
  ChevronRightIcon,
  Clock,
  MinusIcon,
  PlusIcon,
  PrinterIcon,
  Settings2Icon,
} from "lucide-react";

import type { PanelContentProps } from "@/modules/review/types/workspace";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { DownloadFormat } from "@/shared/types/download";
import { DownloadMenu } from "@/shared/components/download/download-menu";
import { cn } from "@/shared/utils/utils";
import { WorkspacePanelContent } from "./workspace-panel-content";

interface DeanStaffWorkspaceHeaderProps extends PanelContentProps {
  courseCode?: string;
  courseTitle?: string;
  status?: string;
  submittedBy?: string;
  draftVersion?: string;
  instructors?: { id: string; name: string; image?: string | null }[];
  viewerRef?: React.RefObject<PdfViewerHandle | null>;
  onPrint?: () => void;
  onDownload?: (format: DownloadFormat) => void;
  downloadingFormat?: DownloadFormat | null;
  pdfReady?: boolean;
  pdfState?: { page: number; total: number; scale: number };
}

export function DeanStaffWorkspaceHeader({
  courseCode,
  courseTitle,
  status,
  submittedBy,
  draftVersion,
  instructors,
  id,
  rejectReason,
  onRejectReasonChange,
  viewerRef,
  onPrint,
  onDownload,
  downloadingFormat,
  pdfReady = false,
  pdfState = { page: 0, total: 0, scale: 1 },
}: DeanStaffWorkspaceHeaderProps) {
  const isChecked = status === "Checked" || status === "CHECKED";
  const badgeLabel = isChecked ? "Checked" : "Awaiting Check";
  const BadgeIcon = isChecked ? CheckCircle2 : Clock;
  const badgeClassName = isChecked
    ? "bg-chart-2/10 border-chart-2/30 text-chart-2"
    : "bg-chart-3/10 border-chart-3/30 text-chart-3";

  const displayInstructors =
    instructors && instructors.length > 0
      ? instructors
      : submittedBy
        ? [{ id: "creator", name: submittedBy, image: null }]
        : [];

  return (
    <TooltipProvider>
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center border-b border-border/70 bg-background px-3 sm:px-4 gap-2">
        {/* Left: navigation + approval status + course info */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <SidebarTrigger className="-ml-1 shrink-0 text-muted-foreground hover:text-foreground" />

          {/* Mobile panel trigger — only visible on small screens */}
          <WorkspacePanelSheet
            title="Print Panel"
            triggerAriaLabel="Open print panel"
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

          <Badge
            variant="outline"
            className={cn(
              "hidden font-bold text-xs px-2.5 py-0.5 rounded-full shrink-0 items-center gap-1.5 whitespace-nowrap sm:inline-flex",
              badgeClassName,
            )}
          >
            <BadgeIcon className="size-3 shrink-0" />
            {badgeLabel}
          </Badge>

          <div className="flex min-w-0 items-center gap-2">
            {courseCode && (
              <Badge
                variant="outline"
                className="hidden border-chart-3/30 bg-chart-3/10 text-chart-3 sm:inline-flex"
              >
                {courseCode}
              </Badge>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground sm:text-base">
                {courseTitle ?? "Syllabus"}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {submittedBy ? `Submitted by ${submittedBy}` : "No instructor assigned"}
                {draftVersion ? ` · ${draftVersion}` : ""}
              </p>
            </div>
          </div>
        </div>

        {/* Right: controls */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2 ml-auto">
          {pdfState.total > 0 && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="PDF controls">
                  <Settings2Icon />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-auto p-2">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => viewerRef?.current?.goToPrevPage()}
                      disabled={pdfState.page <= 1}
                      aria-label="Previous page"
                    >
                      <ChevronLeftIcon />
                    </Button>
                    <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground">
                      {pdfState.page}/{pdfState.total}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => viewerRef?.current?.goToNextPage()}
                      disabled={pdfState.page >= pdfState.total}
                      aria-label="Next page"
                    >
                      <ChevronRightIcon />
                    </Button>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => viewerRef?.current?.zoomOut()}
                      aria-label="Zoom out"
                    >
                      <MinusIcon />
                    </Button>
                    <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground">
                      {Math.round(pdfState.scale * 100)}%
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => viewerRef?.current?.zoomIn()}
                      aria-label="Zoom in"
                    >
                      <PlusIcon />
                    </Button>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          )}

          {displayInstructors.length ? (
            <div className="hidden items-center sm:flex">
              {displayInstructors.map((inst) => {
                const initials = (inst.name || "U")
                  .split(" ")
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase() || "U";
                return (
                  <Tooltip key={inst.id}>
                    <TooltipTrigger asChild>
                      <Avatar className="size-8 -ml-2 first:ml-0 border border-background">
                        {inst.image ? (
                          <AvatarImage src={inst.image} alt={inst.name} />
                        ) : null}
                        <AvatarFallback className="bg-muted text-xs font-semibold text-muted-foreground">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                    </TooltipTrigger>
                    <TooltipContent sideOffset={8}>{inst.name}</TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          ) : null}

          <Separator
            orientation="vertical"
            className="hidden data-[orientation=vertical]:h-5 sm:block"
          />

          <ButtonGroup>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Print"
                  onClick={onPrint}
                  disabled={!pdfReady}
                >
                  <PrinterIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>Print</TooltipContent>
            </Tooltip>

            {onDownload ? (
              <DownloadMenu
                onDownload={onDownload}
                downloadingFormat={downloadingFormat}
                variant="icon"
              />
            ) : null}
          </ButtonGroup>
        </div>
      </header>
    </TooltipProvider>
  );
}
