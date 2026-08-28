"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/shared/components/ui/sidebar";
import { Badge } from "@/shared/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { Toggle } from "@/shared/components/ui/toggle";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/components/ui/collapsible";
import { cn } from "@/shared/utils/utils";
import { isDraftLandingExcludedSection } from "@/modules/syllabus/utils/syllabus-sections";
import { BotMessageSquareIcon, CheckIcon, ChevronRightIcon, CircleIcon, Eye, EyeOff, MessageSquareWarningIcon } from "lucide-react";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type {
  SectionProgress,
} from "@/modules/syllabus/types/syllabus";
import { CompletionGlyph, completionLabel } from "./completion-glyph";
import { InstructorRevisionComments } from "@/modules/syllabus/components/approval/instructor-revision-comments";
import type { ActivityLog } from "@/shared/types/approval";

export interface StructureSidebarNavProps {
  sections: EditableSyllabusSection[];
  activeId: string;
  progressBySection: Record<string, SectionProgress>;
  pendingSuggestionSectionIds?: ReadonlySet<string>;
  syllabusId?: string;
  initialComments?: ActivityLog[];
  activeGroupTitle?: string | null;
  onNavigate: (sectionId: string) => void;
  onNavigateGroup?: (groupTitle: string) => void;
}

export function SyllabusStructureSidebarContent({
  sections,
  activeId,
  activeGroupTitle,
  progressBySection,
  pendingSuggestionSectionIds,
  syllabusId,
  initialComments,
  onNavigate,
  onNavigateGroup,
}: StructureSidebarNavProps) {
  const pendingSet = pendingSuggestionSectionIds ?? new Set<string>();
  const [hideFilledMetadata, setHideFilledMetadata] = useState(true);

  const visibleSections = useMemo(() => {
    const filtered = hideFilledMetadata
      ? sections.filter((section) => {
          if (section.id === activeId) return true;
          if (activeGroupTitle && section.sectionTitle === activeGroupTitle) return true;
          if (!isDraftLandingExcludedSection(section)) return true;
          const status = progressBySection[section.id]?.status ?? "empty";
          return status !== "done";
        })
      : sections;

    const seen = new Set<string>();
    return filtered.filter((section) => {
      if (seen.has(section.id)) return false;
      seen.add(section.id);
      return true;
    });
  }, [sections, activeId, activeGroupTitle, progressBySection, hideFilledMetadata]);

  const groupedSections = useMemo(() => {
    const groups: { title: string; sections: EditableSyllabusSection[] }[] = [];
    const loopSections: EditableSyllabusSection[] = [];

    for (const section of visibleSections) {
      const title = section.sectionTitle;
      if (title) {
        let group = groups.find((g) => g.title === title);
        if (!group) {
          group = { title, sections: [] };
          groups.push(group);
        }
        group.sections.push(section);
      } else if (section.kind === "loop") {
        loopSections.push(section);
      } else {
        const fallback = "General Fields";
        let group = groups.find((g) => g.title === fallback);
        if (!group) {
          group = { title: fallback, sections: [] };
          groups.push(group);
        }
        group.sections.push(section);
      }
    }

    return { groups, loopSections };
  }, [visibleSections]);

  const openRevisionLogs = useMemo(() => {
    if (!initialComments) return [];
    return initialComments.filter((log) => {
      const isResolved =
        Boolean(log.resolvedById) ||
        initialComments.some(
          (other) =>
            other.action === "REVISION_RESOLVED" && other.resolvedById === log.id,
        );
      return !isResolved && Boolean(log.note || log.sectionPath);
    });
  }, [initialComments]);

  const unresolvedCountBySectionId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of openRevisionLogs) {
      if (!log.sectionPath) continue;
      const target = log.sectionPath.toLowerCase().trim();
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }
    return counts;
  }, [openRevisionLogs]);

  const getSectionRevisionCount = (section: EditableSyllabusSection): number => {
    if (unresolvedCountBySectionId.size === 0 || !section) return 0;
    const secId = String(section.id ?? "").toLowerCase().trim();
    if (!secId) return 0;

    const direct = unresolvedCountBySectionId.get(secId) ?? 0;
    if (direct > 0) return direct;

    const secName = ("name" in section && section.name)
      ? String(section.name).toLowerCase().trim()
      : (section.label ? String(section.label).toLowerCase().trim() : "");
    if (secName) {
      const byName = unresolvedCountBySectionId.get(secName) ?? 0;
      if (byName > 0) return byName;
    }

    for (const [path, count] of unresolvedCountBySectionId.entries()) {
      if (
        path === secId ||
        (secName && path === secName) ||
        secId.includes(path) ||
        path.includes(secId)
      ) {
        return count;
      }
    }
    return 0;
  };

  const renderSectionItem = (
    section: EditableSyllabusSection,
    index: number,
  ) => {
    const progress = progressBySection[section.id];
    const status = progress?.status ?? "empty";
    const isActive = !activeGroupTitle && section.id === activeId;
    const hasPendingAi = pendingSet.has(section.id);
    const revisionCount = getSectionRevisionCount(section);

    return (
      <SidebarMenuItem key={`${section.id}-${index}`}>
        <Tooltip>
          <TooltipTrigger asChild>
            <SidebarMenuButton
              isActive={isActive}
              onClick={() => onNavigate(section.id)}
              type="button"
              className={cn(
                "group/item relative justify-between gap-2 pr-2 h-8 rounded-md border border-transparent transition-all",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium before:absolute before:left-0 before:top-1/2 before:h-5 before:w-0.5 before:-translate-y-1/2 before:rounded-full before:bg-primary"
                  : status === "done"
                    ? "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-foreground",
              )}
              aria-current={isActive ? "page" : undefined}
              aria-label={
                isActive ? `${section.label}, current section` : section.label
              }
            >
              <span className="min-w-0 flex-1 truncate text-[13px] leading-none">
                {section.label}
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {revisionCount > 0 ? (
                  <Badge
                    variant="destructive"
                    className="h-4 min-w-4 gap-0.5 px-1 font-mono text-[9px] font-bold tracking-tight bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/25"
                    aria-label={`${revisionCount} revision comment${revisionCount > 1 ? "s" : ""}`}
                  >
                    <MessageSquareWarningIcon
                      className="size-2.5"
                      aria-hidden
                    />
                    <span>{revisionCount}</span>
                  </Badge>
                ) : null}
                {hasPendingAi ? (
                  <Badge
                    variant="secondary"
                    className="h-5 gap-0.5 px-1 font-mono text-[10px] font-bold uppercase tracking-tight bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/20"
                    aria-label="Pending AI suggestion"
                  >
                    <BotMessageSquareIcon
                      className="size-2.5"
                      aria-hidden
                    />
                    AI
                  </Badge>
                ) : null}
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full border text-[10px] transition-colors",
                    status === "done"
                      ? "border-emerald-500/20 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : status === "active"
                        ? "border-amber-500/20 bg-amber-500/15 text-amber-600 dark:text-amber-400"
                        : "border-sidebar-border bg-sidebar-accent text-sidebar-foreground/65",
                  )}
                >
                  {status === "done" ? (
                    <CheckIcon className="size-3" aria-hidden />
                  ) : status === "active" ? (
                    <span className="size-1.5 rounded-full bg-current" aria-hidden />
                  ) : (
                    <CircleIcon className="size-3" aria-hidden />
                  )}
                </span>
              </span>
            </SidebarMenuButton>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8} className="max-w-xs z-50">
            <p className="font-medium">{section.label}</p>
            {revisionCount > 0 ? (
              <p className="text-xs text-rose-500 font-semibold">
                {revisionCount} revision note{revisionCount > 1 ? "s" : ""} from Program Chair
              </p>
            ) : (
              <p className="text-xs opacity-70">{completionLabel(status)}</p>
            )}
          </TooltipContent>
        </Tooltip>
      </SidebarMenuItem>
    );
  };

  return (
    <>
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-widest text-sidebar-foreground/85">
            Draft Sections
          </p>
          <Tooltip>
            <TooltipTrigger asChild>
              <Toggle
                size="sm"
                variant="outline"
                pressed={hideFilledMetadata}
                onPressedChange={setHideFilledMetadata}
                aria-label="Toggle hide filled metadata"
              >
                {hideFilledMetadata ? (
                  <EyeOff aria-hidden />
                ) : (
                  <Eye aria-hidden />
                )}
              </Toggle>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-xs">
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-primary">
                  Hide filled metadata
                </p>
                <p className="text-muted">
                  When on, completed course metadata fields are hidden so you
                  can focus on sections that still need input. The active
                  section always stays visible.
                </p>
              </div>
            </TooltipContent>
          </Tooltip>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        <SidebarGroup className="p-0">
          <SidebarGroupLabel className="flex items-center justify-between px-2 text-xs font-semibold uppercase tracking-widest text-primary">
            <span>Editable Fields</span>
            <Badge variant="outline" className="border-sidebar-border bg-card text-sidebar-foreground text-xs font-semibold shadow-sm">
              {visibleSections.length}
            </Badge>
          </SidebarGroupLabel>

                    <div className="flex flex-col gap-1">
            {groupedSections.groups.map((group, idx) => {
              const isActiveGroup = activeGroupTitle === group.title;
              const containsActive = group.sections.some((s) => s.id === activeId);
              const doneCount = group.sections.filter(
                (s) => progressBySection[s.id]?.status === "done",
              ).length;
              const isComplete = doneCount === group.sections.length;
              const hasPendingGroup = group.sections.some((s) => pendingSet.has(s.id));
              const groupRevisionCount = group.sections.reduce(
                (acc, s) => acc + getSectionRevisionCount(s),
                0,
              );
              return (
                <Collapsible
                  key={group.title}
                  defaultOpen={isActiveGroup || containsActive || groupRevisionCount > 0 || idx === 0}
                  className="group/collapsible"
                >
                  <SidebarGroup className="p-0">
                    <div
                      className={cn(
                        "flex w-full items-center gap-1 rounded-md px-1 py-0.5 transition-colors",
                        isActiveGroup
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "hover:bg-sidebar-accent/50"
                      )}
                    >
                      <CollapsibleTrigger
                        title={`Toggle ${group.title}`}
                        className="flex size-6 shrink-0 items-center justify-center rounded-sm text-sidebar-foreground/60 hover:text-sidebar-foreground data-[state=open]:text-sidebar-foreground/85 transition-colors"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ChevronRightIcon className="size-3 shrink-0 transition-transform group-data-[state=open]/collapsible:rotate-90" />
                      </CollapsibleTrigger>
                      <button
                        type="button"
                        onClick={() => onNavigateGroup?.(group.title)}
                        className={cn(
                          "flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-1 py-1 text-left text-[10px] font-bold uppercase tracking-[0.14em] transition-colors",
                          isActiveGroup
                            ? "text-sidebar-accent-foreground"
                            : "text-sidebar-foreground hover:text-sidebar-foreground"
                        )}
                        aria-current={isActiveGroup ? "page" : undefined}
                        title={group.title}
                      >
                        <span className="truncate">{group.title}</span>
                        {groupRevisionCount > 0 ? (
                          <Badge
                            variant="destructive"
                            className="h-4 gap-0.5 px-1 font-mono text-[9px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 shrink-0"
                          >
                            <MessageSquareWarningIcon className="size-2.5" />
                            <span>{groupRevisionCount}</span>
                          </Badge>
                        ) : null}
                        {hasPendingGroup ? (
                          <span className="inline-flex size-2 rounded-full bg-amber-500 shrink-0" aria-label="Pending AI in group" />
                        ) : null}
                      </button>
                      <span
                        className={cn(
                          "ml-auto rounded px-1 py-0 text-[10px] font-mono font-normal tracking-normal normal-case shrink-0",
                          isComplete
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : "bg-white dark:bg-sidebar-accent text-sidebar-foreground border border-sidebar-border shadow-sm",
                        )}
                      >
                        {doneCount}/{group.sections.length}
                      </span>
                    </div>
                    <CollapsibleContent>
                      <SidebarGroupContent>
                        <SidebarMenu className="gap-0.5 pl-4 pr-1">
                          {group.sections.map((section, index) =>
                            renderSectionItem(section, index),
                          )}
                        </SidebarMenu>
                      </SidebarGroupContent>
                    </CollapsibleContent>
                  </SidebarGroup>
                </Collapsible>
              );
            })}
            {groupedSections.loopSections.length > 0 ? (
              <>
                <div className="my-1.5 border-t border-sidebar-border/20" />
                <SidebarMenu className="gap-0.5">
                  {groupedSections.loopSections.map((section, index) =>
                    renderSectionItem(section, index),
                  )}
                </SidebarMenu>
              </>
            ) : null}
          </div>
        </SidebarGroup>

        {syllabusId ? (
          <Collapsible defaultOpen={openRevisionLogs.length > 0}>
            <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs font-semibold uppercase tracking-widest text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground [&[data-state=open]>div>svg.chevron]:rotate-90">
              <div className="flex items-center gap-2">
                <ChevronRightIcon className="chevron size-3 shrink-0 transition-transform" />
                <MessageSquareWarningIcon className="size-3.5 shrink-0 text-rose-500" />
                <span>Revision Comments</span>
              </div>
              {openRevisionLogs.length > 0 ? (
                <Badge
                  variant="destructive"
                  className="h-4 px-1 font-mono text-[9px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"
                >
                  {openRevisionLogs.length}
                </Badge>
              ) : null}
            </CollapsibleTrigger>
            <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-down data-[state=open]:animate-collapsible-up">
              <div className="max-h-48 overflow-y-auto rounded-md border border-sidebar-border bg-sidebar-accent/50 p-2 mt-1">
                <InstructorRevisionComments
                  id={syllabusId}
                  initialComments={initialComments ?? []}
                />
              </div>
            </CollapsibleContent>
          </Collapsible>
        ) : null}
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
          "--sidebar-width": "19.5rem",
        } as CSSProperties
      }
    >
      <SyllabusStructureSidebarContent {...props} />
    </Sidebar>
  );
}
