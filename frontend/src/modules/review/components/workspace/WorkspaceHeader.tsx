"use client";

import type { PanelContentProps, WorkspaceRole } from "./workspace-panel-data";
import { DeanStaffWorkspaceHeader } from "./WorkspaceHeader.dean-staff";
import { ProgramChairWorkspaceHeader } from "./WorkspaceHeader.program-chair";

interface WorkspaceHeaderProps extends PanelContentProps {
  role: WorkspaceRole;
  courseCode?: string;
  courseTitle?: string;
  draftVersion?: string;
  status?: string;
  submittedBy?: string;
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
