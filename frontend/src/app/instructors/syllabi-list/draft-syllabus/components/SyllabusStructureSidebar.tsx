"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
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

interface StructureSidebarProps {
  groups: SidebarGroupType[];
  activeId: string;
  onSelect: (id: string) => void;
  onRenameItem: (groupId: string, itemId: string, label: string) => void;
  onRenameGroup: (groupId: string, label: string) => void;
  onAddItem: (groupId: string) => void;
}

export function SyllabusStructureSidebarContent({
  groups,
  activeId,
  onSelect,
  onRenameItem,
  onRenameGroup,
  onAddItem,
}: StructureSidebarProps) {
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
    <>
      <SidebarHeader className="px-4 py-3 border-b border-sidebar-border">
        <p className="text-[10px] font-bold uppercase tracking-widest text-sidebar-foreground/60">
          Syllabus Structure
        </p>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        {groups.map((group, groupIdx) => (
          <motion.div
            key={group.id}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25, delay: groupIdx * 0.06, ease: "easeOut" }}
          >
            <SidebarGroup className="p-0 mb-1">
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
                        className="opacity-0 group-hover/grouplabel:opacity-100 transition-opacity ml-auto text-primary hover:text-primary hover:bg-transparent shrink-0"
                      >
                        <Plus />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Add section</TooltipContent>
                  </Tooltip>
                )}
              </SidebarGroupLabel>

              <SidebarMenu>
                {group.items.map((item, itemIdx) => {
                  const editKey = `${group.id}::${item.id}`;
                  return (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{
                        duration: 0.2,
                        delay: groupIdx * 0.06 + itemIdx * 0.03,
                        ease: "easeOut",
                      }}
                    >
                      <SidebarMenuItem>
                        <AnimatePresence mode="wait">
                          {editingItemKey === editKey ? (
                            <motion.div
                              key="editing"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.1 }}
                              className="px-2 py-1"
                            >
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
                            </motion.div>
                          ) : (
                            <motion.div key="viewing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.1 }}>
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
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </SidebarMenuItem>
                    </motion.div>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          </motion.div>
        ))}
      </SidebarContent>
    </>
  );
}

export function SyllabusStructureSidebar(props: StructureSidebarProps) {
  return (
    <Sidebar
      collapsible="none"
      className="hidden h-full shrink-0 border-r border-sidebar-border bg-sidebar md:flex"
      style={
        {
          "--sidebar-width": "17rem",
        } as React.CSSProperties
      }
    >
      <SyllabusStructureSidebarContent {...props} />
    </Sidebar>
  );
}
