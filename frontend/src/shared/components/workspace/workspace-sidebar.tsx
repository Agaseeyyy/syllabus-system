"use client";

import React, { useDeferredValue, useMemo, useState } from "react";
import {
  FileText,
  Table as TableIcon,
  Search,
  Lock,
  ChevronRight,
  Users,
  MessageSquareWarning,
  Bot,
  Check,
  Circle,
} from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/utils/utils";

export interface WorkspaceSectionItem {
  id: string;
  title: string;
  variableCount: number;
  loopCount: number;
  lockedCount: number;
  // Flat haystack (field/loop names and labels) so search can match beyond the title.
  searchText?: string;
  isLockedByOther?: boolean;
  lockedByName?: string;
  revisionCommentsCount?: number;
  hasPendingAi?: boolean;
  progress?: {
    completed: number;
    total: number;
    status: "empty" | "active" | "done";
  };
}

export interface WorkspaceSidebarProps {
  sections: WorkspaceSectionItem[];
  activeSectionId: string;
  onSelectSection: (sectionId: string) => void;
  title?: string;
  subtitle?: string;
  statsText?: string;
  searchPlaceholder?: string;
  className?: string;
}

export function WorkspaceSidebar({
  sections,
  activeSectionId,
  onSelectSection,
  title = "Document Sections",
  subtitle,
  statsText,
  searchPlaceholder = "Search sections or fields...",
  className,
}: WorkspaceSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const deferredQuery = useDeferredValue(searchQuery);

  const filteredSections = useMemo(() => {
    if (!deferredQuery.trim()) return sections;
    const q = deferredQuery.toLowerCase();
    return sections.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.searchText?.toLowerCase().includes(q) ?? false),
    );
  }, [sections, deferredQuery]);

  return (
    <TooltipProvider>
      <aside
        className={cn(
          "flex w-72 lg:w-80 shrink-0 flex-col border-r border-border bg-card/40 overflow-hidden select-none",
          className
        )}
      >
        {/* Top Sidebar Header & Stats */}
        <div className="flex flex-col gap-3 p-3.5 border-b border-border bg-card shrink-0">
          {subtitle && (
            <p
              title={subtitle}
              className="truncate text-sm font-semibold text-foreground sm:hidden"
            >
              {subtitle}
            </p>
          )}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h3 className="text-xs font-semibold text-foreground truncate">
              {title}
            </h3>
            {statsText && (
              <span className="text-xs text-muted-foreground font-medium shrink-0">
                {statsText}
              </span>
            )}
          </div>

          {/* Search Sections */}
          <div className="flex h-8 items-center gap-2">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <Input
              type="text"
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8"
            />
          </div>
        </div>

        {/* Sections List */}
        <ScrollArea className="flex-1 min-h-0 w-full">
          <div className="flex flex-col gap-1 p-2 w-full min-w-0">
            {filteredSections.map((section) => {
              const isActive = section.id === activeSectionId;
              const hasTable = section.loopCount > 0;
              const hasVars = section.variableCount > 0;

              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => onSelectSection(section.id)}
                  title={section.title}
                  className={cn(
                    "group flex items-center justify-between gap-2 rounded-lg p-2.5 text-left text-xs transition-colors cursor-pointer w-full min-w-0",
                    isActive
                      ? "bg-primary/10 text-primary font-semibold border border-primary/30"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground border border-transparent"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                    <div
                      className={cn(
                        "size-6 rounded-md flex items-center justify-center shrink-0 transition-colors",
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground group-hover:text-foreground"
                      )}
                    >
                      {hasTable && !hasVars ? (
                        <TableIcon className="size-3.5" />
                      ) : (
                        <FileText className="size-3.5" />
                      )}
                    </div>

                    <div className="flex flex-col min-w-0 flex-1 overflow-hidden">
                      <span className="truncate text-xs font-medium text-foreground leading-tight">
                        {section.title}
                      </span>
                      <span className="text-xs text-muted-foreground truncate leading-tight mt-0.5">
                        {section.variableCount > 0
                          ? `${section.variableCount} field${section.variableCount > 1 ? "s" : ""}`
                          : ""}
                        {section.variableCount > 0 && section.loopCount > 0 ? " · " : ""}
                        {section.loopCount > 0
                          ? `${section.loopCount} table${section.loopCount > 1 ? "s" : ""}`
                          : ""}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pl-1">
                    {/* Collaborative SSE Lock Presence */}
                    {section.isLockedByOther && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="flex items-center gap-1 rounded bg-warning/15 border border-warning/30 px-1.5 py-0 text-xs font-semibold text-warning">
                            <Users className="size-2.5" />
                            <span className="truncate max-w-12.5">
                              {section.lockedByName || "In use"}
                            </span>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="right">
                          Editing by {section.lockedByName || "another instructor"}
                        </TooltipContent>
                      </Tooltip>
                    )}

                    {/* Program Chair Revision Remarks */}
                    {typeof section.revisionCommentsCount === "number" && section.revisionCommentsCount > 0 && (
                      <Badge
                        variant="outline"
                        size="sm"
                        tint="destructive"
                      >
                        <MessageSquareWarning className="size-2.5" />
                        {section.revisionCommentsCount}
                      </Badge>
                    )}

                    {/* AI Pending Suggestion */}
                    {section.hasPendingAi && (
                      <Badge
                        variant="outline"
                        size="xs"
                        mono
                        bold
                        tint="chart-3"
                        className="shrink-0"
                      >
                        <Bot className="size-2.5" />
                        AI
                      </Badge>
                    )}

                    {/* Syllabus Field Completion Counter */}
                    {section.progress ? (
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 text-xs font-mono font-medium shrink-0",
                          section.progress.status === "done"
                            ? "bg-success/15 text-success border border-success/20"
                            : section.progress.status === "active"
                              ? "bg-warning/10 text-warning border border-warning/20"
                              : "bg-muted/60 text-muted-foreground border border-border/50"
                        )}
                      >
                        {section.progress.completed}/{section.progress.total}
                      </span>
                    ) : null}

                    {/* Syllabus Section Completion Status Glyph */}
                    {section.progress ? (
                      <span
                        className={cn(
                          "flex size-5 items-center justify-center rounded-full border text-xs transition-colors shrink-0",
                          section.progress.status === "done"
                            ? "border-success/20 bg-success/15 text-success"
                            : section.progress.status === "active"
                              ? "border-warning/20 bg-warning/15 text-warning"
                              : "border-border/60 bg-muted/30 text-muted-foreground/45"
                        )}
                        title={
                          section.progress.status === "done"
                            ? "Section Completed"
                            : section.progress.status === "active"
                              ? "In Progress"
                              : "Incomplete"
                        }
                      >
                        {section.progress.status === "done" ? (
                          <Check className="size-3" strokeWidth={2.5} aria-hidden />
                        ) : section.progress.status === "active" ? (
                          <span className="size-1.5 rounded-full bg-current" aria-hidden />
                        ) : (
                          <Circle className="size-3" aria-hidden />
                        )}
                      </span>
                    ) : null}

                    {/* Template Locked Count (Only when not in syllabus progress mode) */}
                    {!section.progress && typeof section.lockedCount === "number" && section.lockedCount > 0 && !section.isLockedByOther && (
                      <Badge
                        variant="outline"
                        size="sm"
                        tint="primary"
                      >
                        <Lock className="size-2.5" />
                        {section.lockedCount}
                      </Badge>
                    )}

                    <ChevronRight
                      className={cn(
                        "size-3.5 transition-transform shrink-0",
                        isActive
                          ? "text-primary translate-x-0.5"
                          : "text-muted-foreground/40 group-hover:text-foreground/70"
                      )}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </ScrollArea>
      </aside>
    </TooltipProvider>
  );
}
