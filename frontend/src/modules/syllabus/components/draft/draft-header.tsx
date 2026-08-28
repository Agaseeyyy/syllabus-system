"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { EyeIcon, SaveIcon, SendIcon } from "lucide-react";
import Link from "next/link";
import { WorkspacePanelSheet } from "@/shared/components/layouts/workspace-panel-sheet";
import type { DownloadFormat } from "@/shared/types/download";
import type { SyllabusCourseMetadata } from "@/modules/syllabus/types/syllabus";
import { DownloadMenu } from "@/shared/components/download/download-menu";
import { getOrdinalSuffix } from "@/shared/utils/utils";

interface DraftHeaderProps {
  sidebarContent?: React.ReactNode;
  course: SyllabusCourseMetadata;
  academicYear: string;
  semester: string;
  yearLevel: number;
  status?: string;
  overallProgress?: number;
  onPreview?: () => void;
  isPreviewing?: boolean;
  onDownload?: (format: DownloadFormat) => void;
  downloadingFormat?: DownloadFormat | null;
  onSave?: () => void;
  isSaving?: boolean;
  hasChanges?: boolean;
  onSubmit?: () => void;
  isSubmitting?: boolean;
  readOnly?: boolean;
}

export function DraftHeader({
  sidebarContent,
  course,
  academicYear,
  semester,
  yearLevel,
  status,
  overallProgress,
  onPreview,
  isPreviewing,
  onDownload,
  downloadingFormat,
  onSave,
  isSaving,
  hasChanges,
  onSubmit,
  isSubmitting,
  readOnly = false,
}: DraftHeaderProps) {
  const programNames = course.programs?.map((program) => program.id).join(", ");

  return (
    <TooltipProvider>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-3 sm:px-4">
        {/* Left: navigation + course info */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <SidebarTrigger className="-ml-1 shrink-0 text-muted-foreground hover:text-foreground" />

          <WorkspacePanelSheet
            title="Syllabus Structure"
            triggerAriaLabel="Open syllabus structure"
            triggerClassName="text-muted-foreground hover:text-foreground"
          >
            {sidebarContent}
          </WorkspacePanelSheet>

          <Badge
            variant="outline"
            className="hidden shrink-0 border-border font-mono text-xs font-bold text-muted-foreground sm:inline-flex"
          >
            {course.courseCode}
          </Badge>

          <div className="flex min-w-0 items-center gap-1.5 text-sm">
            <Link
              href="/instructors/syllabi-list"
              className="truncate font-semibold text-foreground transition-colors hover:text-muted-foreground"
            >
              {course.title}
            </Link>
            <span className="shrink-0 text-muted-foreground">/</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {isPreviewing ? "Previewing" : "Drafting"}
            </span>
          </div>
        </div>

        {/* Right: compact icon controls */}
        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          <Badge
            variant="outline"
            className="hidden max-w-64 truncate text-xs font-medium xl:flex"
            title={programNames}
          >
            {programNames || "No program"}
            {course.units ? ` · ${course.units} units` : ""}
          </Badge>

          <Badge
            variant="secondary"
            className="hidden gap-1.5 text-xs font-medium lg:flex"
          >
            {academicYear || "N/A"}
            {semester ? ` · ${semester}` : ""}
            {yearLevel ? ` · ${yearLevel}${getOrdinalSuffix(yearLevel)} Year` : ""}
          </Badge>

          {!readOnly && onPreview ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onPreview}
                  disabled={isPreviewing}
                  aria-label="Preview"
                >
                  {isPreviewing ? <Spinner data-icon="inline-start" /> : <EyeIcon />}
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>
                {isPreviewing ? "Previewing…" : "Preview"}
              </TooltipContent>
            </Tooltip>
          ) : null}

          {onDownload ? (
            <DownloadMenu
              onDownload={onDownload}
              downloadingFormat={downloadingFormat}
              variant="icon"
            />
          ) : null}

          {!readOnly && onSave ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="default"
                  size="icon"
                  onClick={onSave}
                  disabled={isSaving}
                  aria-label={hasChanges ? "Save Changes" : "Save Draft"}
                >
                  {isSaving ? <Spinner data-icon="inline-start" /> : <SaveIcon />}
                </Button>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>
                {isSaving
                  ? "Saving…"
                  : hasChanges
                    ? "Save Changes"
                    : "Save Draft"}
              </TooltipContent>
            </Tooltip>
          ) : null}

          {!readOnly && onSubmit && status !== "PENDING" && status !== "APPROVED" ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={overallProgress !== 100 ? 0 : undefined} className="inline-flex">
                  <Button
                    variant={overallProgress === 100 ? "default" : "outline"}
                    size="sm"
                    onClick={onSubmit}
                    disabled={overallProgress !== 100 || isSubmitting || isSaving}
                    aria-label="Submit for Review"
                    className="gap-1.5 h-8 text-xs font-medium"
                  >
                    {isSubmitting ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <SendIcon className="size-3.5" />
                    )}
                    <span>Submit for Review</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent sideOffset={8}>
                {overallProgress === 100
                  ? "Submit syllabus to Program Chair for review"
                  : `Complete all sections before submitting (${overallProgress}% completed)`}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </header>
    </TooltipProvider>
  );
}
