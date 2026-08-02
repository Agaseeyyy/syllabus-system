"use client";

import type { PanelContentProps, WorkspaceRole } from "@/modules/review/types/workspace";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { DownloadFormat } from "@/shared/types/download";
import { DeanStaffWorkspaceHeader } from "./workspace-header.dean-staff";
import { ProgramChairWorkspaceHeader } from "./workspace-header.program-chair";

interface WorkspaceHeaderProps extends PanelContentProps {
  role: WorkspaceRole;
  courseCode?: string;
  courseTitle?: string;
  draftVersion?: string;
  status?: string;
  submittedBy?: string;
  instructors?: { id: string; name: string }[];
  viewerRef?: React.RefObject<PdfViewerHandle | null>;
  onPrint?: () => void;
  onDownload?: (format: DownloadFormat) => void;
  downloadingFormat?: DownloadFormat | null;
  pdfReady?: boolean;
  pdfState?: { page: number; total: number; scale: number };
}

export function WorkspaceHeader({
  role,
  ...props
}: WorkspaceHeaderProps) {
  if (role === "dean-staff") {
    return <DeanStaffWorkspaceHeader {...props} />;
  }
  return <ProgramChairWorkspaceHeader {...props} />;
}
