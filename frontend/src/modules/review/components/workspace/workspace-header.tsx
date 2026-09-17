"use client";

import type { PanelContentProps, WorkspaceRole } from "@/modules/review/types/workspace";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { DownloadFormat } from "@/shared/types/download";
import { DeanStaffWorkspaceHeader } from "./workspace-header.dean-staff";
import { ProgramChairWorkspaceHeader } from "./workspace-header.program-chair";
import { InstructorWorkspaceHeader } from "./workspace-header.instructor";

interface WorkspaceHeaderProps extends PanelContentProps {
  role: WorkspaceRole;
  courseCode?: string;
  courseTitle?: string;
  draftVersion?: string;
  status?: string;
  isPublic?: boolean;
  publicShareToken?: string | null;
  submittedBy?: string;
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
}

export function WorkspaceHeader({
  role,
  ...props
}: WorkspaceHeaderProps) {
  if (role === "dean-staff") {
    return <DeanStaffWorkspaceHeader {...props} />;
  }
  if (role === "instructor") {
    return <InstructorWorkspaceHeader {...props} />;
  }
  return <ProgramChairWorkspaceHeader {...props} />;
}
