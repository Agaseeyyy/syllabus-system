import * as React from "react";
import { Lock, Pencil, Plus } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { StatusIcon } from "./StatusIcon";
import type { SidebarGroup as SidebarGroupType, SidebarItem } from "../types";

export function SyllabusStructureSidebar({
  groups,
  activeId,
  onSelect,
  onRenameItem,
  onRenameGroup,
  onAddItem,
}: {
  groups: SidebarGroupType[];
  activeId: string;
  onSelect: (id: string) => void;
  onRenameItem: (groupId: string, itemId: string, label: string) => void;
  onRenameGroup: (groupId: string, label: string) => void;
  onAddItem: (groupId: string) => void;
}) {
  const [editingItemKey, setEditingItemKey] = React.useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = React.useState<string | null>(null);
  const [draftLabel, setDraftLabel] = React.useState("");

  function startEditItem(groupId: string, item: SidebarItem) {
    setEditingItemKey(`${groupId}::${item.id}`);
    setDraftLabel(item.label);
  }

  function commitItem(groupId: string, itemId: string) {
    if (draftLabel.trim()) onRenameItem(groupId, itemId, draftLabel.trim());
    setEditingItemKey(null);
  }

  function startEditGroup(group: SidebarGroupType) {
    if (group.locked) return;
    setEditingGroupId(group.id);
    setDraftLabel(group.label);
  }

  function commitGroup(groupId: string) {
    if (draftLabel.trim()) onRenameGroup(groupId, draftLabel.trim());
    setEditingGroupId(null);
  }

  return (
    <Sidebar
      collapsible="none"
      className="hidden md:flex border-r border-sidebar-border"
      style={{ width: "17rem" } as React.CSSProperties}
    >
      <SidebarHeader className="px-4 py-3 border-b border-sidebar-border">
        <p className="text-[10px] font-bold uppercase tracking-widest text-sidebar-foreground/60">
          Syllabus Structure
        </p>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        {groups.map((group) => (
          <SidebarGroup key={group.id} className="p-0 mb-1">
            <SidebarGroupLabel className="flex items-center gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-widest text-primary group/grouplabel">
              {group.locked ? (
                <Lock className="size-3 shrink-0" />
              ) : (
                <Pencil className="size-3 shrink-0" />
              )}

              {editingGroupId === group.id ? (
                <Input
                  autoFocus
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  onBlur={() => commitGroup(group.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitGroup(group.id);
                    if (e.key === "Escape") setEditingGroupId(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="h-5 flex-1 min-w-0 bg-transparent border-0 border-b border-primary rounded-none px-0 text-[10px] uppercase tracking-widest shadow-none focus-visible:ring-0"
                />
              ) : (
                <span
                  className={cn("flex-1 truncate", !group.locked && "cursor-pointer")}
                  onDoubleClick={() => startEditGroup(group)}
                  title={!group.locked ? "Double-click to rename" : undefined}
                >
                  {group.label}
                </span>
              )}

              {!group.locked && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onAddItem(group.id)}
                      className="size-4 opacity-0 group-hover/grouplabel:opacity-100 transition-opacity ml-auto text-primary hover:text-primary hover:bg-transparent shrink-0"
                    >
                      <Plus className="size-3" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Add section</TooltipContent>
                </Tooltip>
              )}
            </SidebarGroupLabel>

            <SidebarMenu>
              {group.items.map((item) => {
                const editKey = `${group.id}::${item.id}`;
                return (
                  <SidebarMenuItem key={item.id}>
                    {editingItemKey === editKey ? (
                      <div className="px-2 py-1">
                        <Input
                          autoFocus
                          value={draftLabel}
                          onChange={(e) => setDraftLabel(e.target.value)}
                          onBlur={() => commitItem(group.id, item.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitItem(group.id, item.id);
                            if (e.key === "Escape") setEditingItemKey(null);
                          }}
                          className="h-7 bg-transparent border-0 border-b border-primary rounded-none px-0 text-sm shadow-none focus-visible:ring-0"
                        />
                      </div>
                    ) : (
                      <SidebarMenuButton
                        isActive={item.id === activeId}
                        onClick={() => onSelect(item.id)}
                        onDoubleClick={() =>
                          !group.locked && startEditItem(group.id, item)
                        }
                        className="justify-between"
                        title={!group.locked ? "Double-click to rename" : undefined}
                      >
                        <span
                          className={cn(
                            "text-sm truncate",
                            item.status === "empty"
                              ? "text-sidebar-foreground/50"
                              : "text-sidebar-foreground",
                          )}
                        >
                          {item.label}
                        </span>
                        <StatusIcon status={item.status} />
                      </SidebarMenuButton>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  );
}
