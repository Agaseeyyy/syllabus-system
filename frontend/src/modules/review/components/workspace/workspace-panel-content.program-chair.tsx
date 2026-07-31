"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  ArrowLeftIcon,
  PencilIcon,
} from "lucide-react";
import Link from "next/link";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/shared/components/ui/sidebar";

import { ActivityFeed } from "@/modules/syllabus/components/approval/activity-feed";

import {
  type PanelContentProps,
  type WorkspaceChecklistItem,
} from "@/modules/review/types/workspace";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending Review",
  DRAFT: "Draft",
  REVISION: "Under Revision",
  APPROVED: "Approved",
};

export function ProgramChairWorkspacePanelContent({
  id,
  status,
  sections,
  openSectionPaths,
  onComment,
}: PanelContentProps) {
  return (
    <>
      <SidebarHeader className="gap-2 border-b border-border p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="sm" className="-ml-1.5 w-fit text-muted-foreground">
              <Link href="/program-chair/review-queue">
                <ArrowLeftIcon className="size-3.5" />
                <span className="text-xs">Workspace</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        <p className="text-xs font-semibold text-foreground">Sections</p>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        {sections?.length ? (
          <SidebarGroup className="p-2">
            <SidebarGroupContent className="flex flex-col gap-1">
              {sections.map((section) => {
                const hasOpen = openSectionPaths?.has(section.id);
                return (
                  <div
                    key={section.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2 py-1.5"
                  >
                    <span className="min-w-0 truncate text-xs text-foreground">
                      {section.label}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {hasOpen ? (
                        <Badge
                          variant="outline"
                          className="border-chart-3/30 bg-chart-3/10 text-chart-3 px-1.5 py-0 text-[10px]"
                        >
                          Open
                        </Badge>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-6"
                        onClick={() => onComment?.(section.id)}
                        disabled={!onComment}
                      >
                        <PencilIcon className="size-3" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </SidebarGroupContent>
          </SidebarGroup>
        ) : (
          <SidebarGroup className="p-2">
            <SidebarGroupContent>
              <p className="px-1 text-[10px] text-muted-foreground">
                No sections available.
              </p>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarSeparator />

      <SidebarGroup className="p-2">
        <SidebarGroupContent className="flex flex-col gap-1.5">
          <p className="px-1 text-[11px] font-semibold text-foreground">
            Activity
          </p>
          {status ? (
            <p className="px-1 text-[10px] text-muted-foreground">
              Status:{" "}
              <span className="font-medium text-foreground">
                {STATUS_LABEL[status] ?? status}
              </span>
            </p>
          ) : null}
          {id ? <ActivityFeed id={id} /> : null}
        </SidebarGroupContent>
      </SidebarGroup>
    </>
  );
}


