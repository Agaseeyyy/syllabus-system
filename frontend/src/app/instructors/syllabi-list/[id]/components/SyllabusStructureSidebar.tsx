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
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusIcon } from "./StatusIcon";
import type { SidebarGroup as SidebarGroupType, SidebarItem } from "../types";

export interface StructureSidebarNavProps {
  groups: SidebarGroupType[];
  activeId: string;
  onNavigate: (sectionId: string) => void;
}

export function SyllabusStructureSidebarContent({
  groups,
  activeId,
  onNavigate,
}: StructureSidebarNavProps) {
  return (
    <>
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-sidebar-foreground/60">
          Syllabus Structure
        </p>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        {groups.map((group) => (
          <SidebarGroup key={group.id} className="mb-1 p-0">
            <SidebarGroupLabel className="flex items-center gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-widest text-primary">
              {group.locked ? (
                <Lock className="size-3 shrink-0" />
              ) : null}
              <span className="min-w-0 flex-1 truncate">{group.label}</span>
            </SidebarGroupLabel>

            <SidebarMenu>
              {group.items.map((item: SidebarItem) => (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    isActive={item.id === activeId}
                    onClick={() => onNavigate(item.id)}
                    type="button"
                    className="justify-between gap-2"
                  >
                    <span
                      className={cn(
                        "truncate text-sm",
                        item.status === "empty"
                          ? "text-sidebar-foreground/50"
                          : "text-sidebar-foreground",
                      )}
                    >
                      {item.label}
                    </span>
                    <StatusIcon status={item.status} />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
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
