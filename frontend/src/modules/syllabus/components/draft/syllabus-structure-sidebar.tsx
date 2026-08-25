"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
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
import { BotMessageSquareIcon, ChevronRightIcon, Eye, EyeOff, MessageSquareWarningIcon } from "lucide-react";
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
  onNavigate: (sectionId: string) => void;
}

export function SyllabusStructureSidebarContent({
  sections,
  activeId,
  progressBySection,
  pendingSuggestionSectionIds,
  syllabusId,
  initialComments,
  onNavigate,
}: StructureSidebarNavProps) {
  const pendingSet = pendingSuggestionSectionIds ?? new Set<string>();
  const [hideFilledMetadata, setHideFilledMetadata] = useState(true);

  const visibleSections = useMemo(() => {
    const filtered = hideFilledMetadata
      ? sections.filter((section) => {
          if (section.id === activeId) return true;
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
  }, [sections, activeId, progressBySection, hideFilledMetadata]);

  const groupedSections = useMemo(() => {
    const groups: { title: string; sections: EditableSyllabusSection[] }[] = [];
    const loopSections: EditableSyllabusSection[] = [];

    for (const section of visibleSections) {
      if (section.kind === "loop") {
        loopSections.push(section);
        continue;
      }
      const title = section.sectionTitle || "General Fields";
      let group = groups.find((g) => g.title === title);
      if (!group) {
        group = { title, sections: [] };
        groups.push(group);
      }
      group.sections.push(section);
    }

    return { groups, loopSections };
  }, [visibleSections]);

  const renderSectionItem = (
    section: EditableSyllabusSection,
    index: number,
  ) => {
    const progress = progressBySection[section.id];
    const status = progress?.status ?? "empty";
    const isActive = section.id === activeId;
    const hasPendingAi = pendingSet.has(section.id);

    return (
      <SidebarMenuItem key={`${section.id}-${index}`}>
        <SidebarMenuButton
          isActive={isActive}
          onClick={() => onNavigate(section.id)}
          type="button"
          className="justify-between gap-2 pr-2"
          aria-current={isActive ? "page" : undefined}
          title={isActive ? "Current section" : undefined}
          aria-label={
            isActive ? `${section.label}, current section` : section.label
          }
        >
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              status === "empty"
                ? "text-sidebar-foreground/50"
                : "text-sidebar-foreground",
            )}
          >
            {section.label}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {hasPendingAi ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge
                    variant="secondary"
                    className="h-5 gap-0.5 px-1 font-mono text-xs font-bold uppercase tracking-tight"
                    aria-label="Pending AI suggestion"
                  >
                    <BotMessageSquareIcon
                      className="size-2.5 opacity-80"
                      aria-hidden
                    />
                    AI
                  </Badge>
                </TooltipTrigger>
                <TooltipContent side="left">
                  Pending AI suggestion, review in the assistant panel
                </TooltipContent>
              </Tooltip>
            ) : null}
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex cursor-default">
                  <CompletionGlyph status={status} />
                </span>
              </TooltipTrigger>
              <TooltipContent side="left">
                {completionLabel(status)}
              </TooltipContent>
            </Tooltip>
          </div>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <>
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-widest text-sidebar-foreground/60">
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
            <Badge variant="outline" className="text-xs">
              {visibleSections.length}
            </Badge>
          </SidebarGroupLabel>

                    <SidebarMenu>
            {groupedSections.groups.map((group) => (
              <div key={group.title} className="flex flex-col gap-0.5">
                <p className="px-2 pt-2 pb-0.5 text-[11px] font-semibold uppercase tracking-widest text-sidebar-foreground/50">
                  {group.title}
                </p>
                {group.sections.map((section, index) =>
                  renderSectionItem(section, index),
                )}
              </div>
            ))}
            {groupedSections.loopSections.length > 0 ? (
              <div className="flex flex-col gap-0.5">
                <p className="px-2 pt-2 pb-0.5 text-[11px] font-semibold uppercase tracking-widest text-sidebar-foreground/50">
                  Document Sections
                </p>
                {groupedSections.loopSections.map((section, index) =>
                  renderSectionItem(section, index),
                )}
              </div>
            ) : null}
          </SidebarMenu>
        </SidebarGroup>

        {syllabusId ? (
          <Collapsible>
            <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-semibold uppercase tracking-widest text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground [&[data-state=open]>svg]:rotate-90">
              <ChevronRightIcon className="size-3 shrink-0 transition-transform" />
              <MessageSquareWarningIcon className="size-3.5 shrink-0" />
              <span>Revision Comments</span>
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
          "--sidebar-width": "17rem",
        } as CSSProperties
      }
    >
      <SyllabusStructureSidebarContent {...props} />
    </Sidebar>
  );
}
