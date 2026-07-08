"use client";

import {
  type PanelContentProps,
  type WorkspaceRole,
} from "@/modules/review/types/workspace";
import { DeanStaffWorkspacePanelContent } from "./workspace-panel-content.dean-staff";
import { ProgramChairWorkspacePanelContent } from "./workspace-panel-content.program-chair";

interface WorkspacePanelContentProps extends PanelContentProps {
  role: WorkspaceRole;
}

// ─── Shared inner content (used by both desktop aside and mobile Sheet) ───────

export function WorkspacePanelContent({
  role,
  ...props
}: WorkspacePanelContentProps) {
  if (role === "dean-staff") {
    return <DeanStaffWorkspacePanelContent {...props} />;
  }
  return <ProgramChairWorkspacePanelContent {...props} />;
}