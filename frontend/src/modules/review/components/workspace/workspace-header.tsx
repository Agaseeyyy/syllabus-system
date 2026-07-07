"use client";

import type { PanelContentProps, WorkspaceRole } from "@/modules/review/types/workspace";
import { DeanStaffWorkspaceHeader } from "./workspace-header.dean-staff";
import { ProgramChairWorkspaceHeader } from "./workspace-header.program-chair";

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
