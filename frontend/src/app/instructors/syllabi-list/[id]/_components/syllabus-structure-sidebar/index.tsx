"use client";

import type { CSSProperties } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { StatusIcon } from "../status-icon";
import type {
  EditableSyllabusSection,
  SectionProgress,
} from "../../types";

export interface StructureSidebarNavProps {
  sections: EditableSyllabusSection[];
  activeId: string;
  progressBySection: Record<string, SectionProgress>;
  onNavigate: (sectionId: string) => void;
}

export function SyllabusStructureSidebarContent({
  sections,
  activeId,
  progressBySection,
  onNavigate,
}: StructureSidebarNavProps) {
  return (
    <>
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-sidebar-foreground/60">
          Draft Sections
        </p>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        <SidebarGroup className="p-0">
          <SidebarGroupLabel className="flex items-center justify-between px-2 text-[10px] font-semibold uppercase tracking-widest text-primary">
            <span>Editable Fields</span>
            <Badge variant="outline" className="text-[10px]">
              {sections.length}
            </Badge>
          </SidebarGroupLabel>

          <SidebarMenu>
            {sections.map((section) => {
              const progress = progressBySection[section.id];

              return (
                <SidebarMenuItem key={section.id}>
                  <SidebarMenuButton
                    isActive={section.id === activeId}
                    onClick={() => onNavigate(section.id)}
                    type="button"
                    className="justify-between gap-2"
                  >
                    <span
                      className={cn(
                        "truncate text-sm",
                        progress?.status === "empty"
                          ? "text-sidebar-foreground/50"
                          : "text-sidebar-foreground",
                      )}
                    >
                      {section.label}
                    </span>
                    <StatusIcon status={progress?.status ?? "empty"} />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
    </>
  );
}

export function SyllabusStructureSidebar(props: StructureSidebarNavProps) {
  return (
    <Sidebar
      collapsible="none"
      className="hidden h-full shrink-0 border-r border-sidebar-border bg-sidebar md:flex"
      style={
        {
          "--sidebar-width": "17rem",
        } as CSSProperties
      }
    >
      <SyllabusStructureSidebarContent {...props} />
    </Sidebar>
  );
}
