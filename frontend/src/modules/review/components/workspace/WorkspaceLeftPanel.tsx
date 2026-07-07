"use client";

import { Sidebar } from "@/shared/components/ui/sidebar";

import {
  type PanelContentProps,
  type WorkspaceRole,
} from "./workspace-panel-data";
import { DeanStaffWorkspacePanelContent } from "./WorkspacePanelContent.dean-staff";
import { ProgramChairWorkspacePanelContent } from "./WorkspacePanelContent.program-chair";

export type { WorkspaceRole, PanelContentProps };

interface WorkspacePanelContentProps extends PanelContentProps {
  role: WorkspaceRole;
}

interface WorkspaceLeftPanelProps extends PanelContentProps {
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

// ─── Desktop aside — hidden on mobile ────────────────────────────────────────

export function WorkspaceLeftPanel({
  role,
  ...props
}: WorkspaceLeftPanelProps) {
  return (
    <Sidebar
      collapsible="none"
      className="hidden h-full shrink-0 border-r border-border bg-sidebar md:flex"
      style={
        {
          "--sidebar-width": "20rem",
        } as React.CSSProperties
      }
    >
      <WorkspacePanelContent role={role} {...props} />
    </Sidebar>
  );
}
