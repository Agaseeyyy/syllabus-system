"use client";

import { Sidebar } from "@/shared/components/ui/sidebar";
import {
  type PanelContentProps,
  type WorkspaceRole,
} from "@/modules/review/types/workspace";
import { WorkspacePanelContent } from "./workspace-panel-content";

interface WorkspaceLeftPanelProps extends PanelContentProps {
  role: WorkspaceRole;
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
