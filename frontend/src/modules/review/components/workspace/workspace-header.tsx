"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import { WorkspacePanelSheet } from "@/shared/components/layouts/workspace-panel-sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { Eye, PencilIcon, PrinterIcon } from "lucide-react";
import Link from "next/link";

import type { PanelContentProps, WorkspaceRole } from "@/modules/review/types/workspace";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { DownloadFormat } from "@/shared/types/download";
import { DownloadMenu } from "@/shared/components/download/download-menu";
import { PublicSharePopover } from "@/modules/syllabus";
import { getCourseCodeStatus } from "@/modules/review/utils/workspace-status";
import { WorkspacePanelContent } from "./workspace-panel-content";
import { WorkspacePdfControls } from "./workspace-pdf-controls";

interface WorkspaceHeaderProps extends PanelContentProps {
  role: WorkspaceRole;
  draftVersion?: string;
  submittedBy?: string;
  isPublic?: boolean;
  publicShareToken?: string | null;
  instructors?: { id: string; name: string; image?: string | null }[];
  viewerRef?: React.RefObject<PdfViewerHandle | null>;
  onPrint?: () => void;
  onDownload?: (format: DownloadFormat) => void;
  downloadingFormat?: DownloadFormat | null;
  pdfReady?: boolean;
  pdfState?: { page: number; total: number; scale: number };
  /** Mobile sheet body for the instructor workspace (revision comments). */
  mobilePanel?: React.ReactNode;
  /** Switches the instructor workspace from view to edit mode. */
  onEdit?: () => void;
  /** When set (dean-staff workspace), renders an "Edit syllabus" link to this
   * editor route. Instructor uses `onEdit` to toggle edit mode in place. */
  editHref?: string;
  headerActions?: React.ReactNode;
  /** Staff export toggle for the download menu (absent = server default). */
  annotations?: { checked: boolean; onCheckedChange: (checked: boolean) => void };
  canManageSyllabus?: boolean;
  canEdit?: boolean;
  compareMode?: boolean;
}

/**
 * The review workspace header. One shell for all three roles: the course
 * identity, the PDF controls, the instructor avatars and the print/download
 * group are shared, and only the mobile panel body and the edit/share actions
 * vary. The variation is by role rather than by prop so a role that gains or
 * loses a control changes in one place.
 */
export function WorkspaceHeader({
  role,
  courseCode,
  courseTitle,
  status,
  submittedBy,
  draftVersion,
  draftComments,
  isPublic,
  publicShareToken,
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
  mobilePanel,
  onEdit,
  editHref,
  headerActions,
  annotations,
  canManageSyllabus = true,
  canEdit = canManageSyllabus,
  compareMode = false,
}: WorkspaceHeaderProps) {
  const courseStatus = getCourseCodeStatus(status);

  const displayInstructors =
    instructors && instructors.length > 0
      ? instructors
      : submittedBy
        ? [{ id: "creator", name: submittedBy, image: null }]
        : [];

  return (
    <TooltipProvider>
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center border-b border-border/70 bg-background px-3 sm:px-4 gap-2">
        {/* Left: navigation + course info */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <SidebarTrigger className="-ml-1 shrink-0" />

          {/* The review/side panel stays closed while comparing syllabi. */}
          {!compareMode && role === "dean-staff" ? (
            <WorkspacePanelSheet title="Print Panel" triggerAriaLabel="Open print panel">
              <WorkspacePanelContent
                role="dean-staff"
                id={id}
                courseCode={courseCode}
                courseTitle={courseTitle}
                rejectReason={rejectReason}
                onRejectReasonChange={onRejectReasonChange}
              />
            </WorkspacePanelSheet>
          ) : !compareMode && role === "program-chair" ? (
            <div className="relative">
              <WorkspacePanelSheet title="Review Comments" triggerAriaLabel="Open review panel">
                <WorkspacePanelContent
                  role="program-chair"
                  id={id}
                  courseCode={courseCode}
                  courseTitle={courseTitle}
                  rejectReason={rejectReason}
                  onRejectReasonChange={onRejectReasonChange}
                />
              </WorkspacePanelSheet>
              {draftComments && draftComments.length > 0 && (
                <Badge size="xs" className="absolute -right-1 -top-1 h-4 w-4 justify-center">
                  {draftComments.length}
                </Badge>
              )}
            </div>
          ) : !compareMode && mobilePanel ? (
            <WorkspacePanelSheet
              title="Revision Comments"
              triggerAriaLabel="Open revision comments"
            >
              {mobilePanel}
            </WorkspacePanelSheet>
          ) : null}

          <div className="flex min-w-0 items-center gap-2">
            {courseCode && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge
                    variant={courseStatus.variant ?? "outline"}
                    tint={courseStatus.tint}
                    mono
                    semibold
                    className="hidden sm:inline-flex cursor-default"
                  >
                    {courseCode}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="text-xs">{courseStatus.label}</p>
                </TooltipContent>
              </Tooltip>
            )}
            <div className="min-w-0">
              <p className="hidden truncate text-sm font-semibold text-foreground sm:block sm:text-base">
                {courseTitle ?? "Syllabus"}
              </p>
              <p className="hidden truncate text-xs text-muted-foreground sm:block">
                {submittedBy ? `Submitted by ${submittedBy}` : "No instructor assigned"}
                {draftVersion ? ` · ${draftVersion}` : ""}
              </p>
            </div>
          </div>
        </div>

        {/* Right: controls */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2 ml-auto">
          <WorkspacePdfControls viewerRef={viewerRef} pdfState={pdfState} />

          {headerActions}

          {displayInstructors.length ? (
            <div className="hidden items-center sm:flex">
              {displayInstructors.map((inst) => {
                const initials =
                  (inst.name || "U")
                    .split(" ")
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join("")
                    .toUpperCase() || "U";
                return (
                  <Tooltip key={inst.id}>
                    <TooltipTrigger asChild>
                      <Avatar className="-ml-2 first:ml-0">
                        {inst.image ? <AvatarImage src={inst.image} alt={inst.name} /> : null}
                        <AvatarFallback>{initials}</AvatarFallback>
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

          {/* Instructor-only: edit mode and the public share link */}
          {role === "instructor" ? (
            <>
              {!canEdit ? (
                <Badge variant="outline" size="sm">
                  <Eye className="size-3.5" />
                  <span>View only</span>
                </Badge>
              ) : onEdit ? (
                <Button
                  variant="outline"
                  aria-label="Edit syllabus"
                  onClick={onEdit}
                >
                  <PencilIcon className="size-4" />
                  <span className="hidden sm:inline">Edit syllabus</span>
                </Button>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex">
                      <Button variant="outline" disabled aria-label="Edit syllabus">
                        <PencilIcon className="size-4" />
                        <span className="hidden sm:inline">Edit syllabus</span>
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent sideOffset={8}>
                    {status === "PENDING"
                      ? "Cannot edit while under Program Chair review"
                      : status === "APPROVED"
                        ? "Approved syllabi cannot be modified directly"
                        : "Syllabus is currently read-only"}
                  </TooltipContent>
                </Tooltip>
              )}

              {canManageSyllabus && id ? (
                <PublicSharePopover
                  syllabusId={id}
                  status={status}
                  isPublic={isPublic}
                  shareToken={publicShareToken}
                />
              ) : null}
            </>
          ) : null}

          {role === "dean-staff" && editHref ? (
            <Button asChild variant="outline" aria-label="Edit syllabus">
              <Link href={editHref}>
                <PencilIcon className="size-4" />
                <span className="hidden sm:inline">Edit syllabus</span>
              </Link>
            </Button>
          ) : null}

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
                annotations={annotations}
                pdfUnavailableReason={pdfReady ? undefined : "PDF preview still generating"}
                variant="icon"
              />
            ) : null}
          </ButtonGroup>
        </div>
      </header>
    </TooltipProvider>
  );
}
