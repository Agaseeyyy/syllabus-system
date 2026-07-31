"use client";

import { Badge } from "@/shared/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/components/ui/breadcrumb";
import { Button } from "@/shared/components/ui/button";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { Spinner } from "@/shared/components/ui/spinner";
import Link from "next/link";
import { WorkspacePanelSheet } from "@/shared/components/layouts/workspace-panel-sheet";
import type { DownloadFormat } from "@/modules/syllabus/types/download";
import type { SyllabusCourseMetadata } from "@/modules/syllabus/types/syllabus";
import { DownloadMenu } from "./download-menu";
import { getOrdinalSuffix } from "@/shared/lib/utils";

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
    <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-background shrink-0">
      <div className="flex items-center gap-2 min-w-0">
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
          className="font-mono text-[10px] font-bold shrink-0 border-border text-muted-foreground"
        >
          {course.courseCode}
        </Badge>

        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild className="line-clamp-1 max-md:max-w-28">
                <Link
                  href="/instructors/syllabi-list"
                  className="truncate text-base font-bold text-foreground transition-colors hover:text-muted-foreground"
                >
                  {course.title}
                </Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator>/</BreadcrumbSeparator>
            <BreadcrumbItem>
              <BreadcrumbPage className="text-sm text-muted-foreground">
                {isPreviewing ? "Previewing" : "Drafting"}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      <div className="flex items-center gap-2 shrink-0">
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
          {academicYear || "No year"}
          {semester ? ` · ${semester}` : ""}
          {yearLevel ? ` · ${yearLevel}${getOrdinalSuffix(yearLevel)} Year` : ""}
        </Badge>

        {!readOnly && onPreview ? (
          <Button
            variant="outline"
            className="text-xs"
            onClick={onPreview}
            disabled={isPreviewing}
          >
            {isPreviewing ? <Spinner data-icon="inline-start" /> : null}
            {isPreviewing ? "Previewing..." : "Preview"}
          </Button>
        ) : null}

        {onDownload ? (
          <DownloadMenu
            onDownload={onDownload}
            downloadingFormat={downloadingFormat}
          />
        ) : null}

        {!readOnly && onSave ? (
          <Button className="text-xs" onClick={onSave} disabled={isSaving}>
            {isSaving ? <Spinner data-icon="inline-start" /> : null}
            {isSaving
              ? "Saving..."
              : hasChanges
                ? "Save Changes"
                : "Save Draft"}
          </Button>
        ) : null}

        {!readOnly && onSubmit && overallProgress === 100 && status !== "PENDING" && status !== "APPROVED" ? (
          <Button
            variant="default"
            className="text-xs bg-emerald-600 hover:bg-emerald-700"
            onClick={onSubmit}
            disabled={isSubmitting || isSaving || hasChanges}
          >
            {isSubmitting ? <Spinner data-icon="inline-start" /> : null}
            {isSubmitting ? "Submitting..." : "Submit for Review"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
