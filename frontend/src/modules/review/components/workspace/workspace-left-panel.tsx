"use client";

import { Sidebar, SidebarContent } from "@/shared/components/ui/sidebar";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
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
      <SidebarContent className="overflow-hidden">
        <ScrollArea className="min-h-0 flex-1">
          <WorkspacePanelContent role={role} {...props} />
        </ScrollArea>
      </SidebarContent>
    </Sidebar>
  );
}
