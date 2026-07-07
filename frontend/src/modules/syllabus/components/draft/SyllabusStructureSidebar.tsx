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
import { cn } from "@/shared/lib/utils";
import { isDraftLandingExcludedSection } from "@/shared/utils/syllabus.utils";
import {
  BotMessageSquareIcon,
  Circle,
  CircleCheck,
  Eye,
  EyeOff,
  PenLine,
} from "lucide-react";
import type {
  EditableSyllabusSection,
  SectionProgress,
  SectionStatus,
} from "@/modules/syllabus/types";

export interface StructureSidebarNavProps {
  sections: EditableSyllabusSection[];
  activeId: string;
  progressBySection: Record<string, SectionProgress>;
  pendingSuggestionSectionIds?: ReadonlySet<string>;
  onNavigate: (sectionId: string) => void;
}

function CompletionGlyph({ status }: { status: SectionStatus }) {
  if (status === "done") {
    return (
      <CircleCheck
        className="size-3.5 shrink-0 text-green-600 dark:text-green-500"
        aria-hidden
      />
    );
  }
  if (status === "active") {
    return (
      <PenLine
        className="size-3.5 shrink-0 text-amber-600 dark:text-amber-500"
        aria-hidden
      />
    );
  }
  return (
    <Circle
      className="size-3.5 shrink-0 text-muted-foreground/45"
      aria-hidden
    />
  );
}

function completionLabel(status: SectionStatus): string {
  if (status === "done") return "Completed";
  if (status === "active") return "In progress";
  return "Incomplete";
}

export function SyllabusStructureSidebarContent({
  sections,
  activeId,
  progressBySection,
  pendingSuggestionSectionIds,
  onNavigate,
}: StructureSidebarNavProps) {
  const pendingSet = pendingSuggestionSectionIds ?? new Set<string>();
  const [hideFilledMetadata, setHideFilledMetadata] = useState(true);

  const visibleSections = useMemo(() => {
    if (!hideFilledMetadata) return sections;
    return sections.filter((section) => {
      if (section.id === activeId) return true;
      if (!isDraftLandingExcludedSection(section)) return true;
      const status = progressBySection[section.id]?.status ?? "empty";
      return status !== "done";
    });
  }, [sections, activeId, progressBySection, hideFilledMetadata]);

  return (
    <>
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-widest text-sidebar-foreground/60">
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
          <SidebarGroupLabel className="flex items-center justify-between px-2 text-[10px] font-semibold uppercase tracking-widest text-primary">
            <span>Editable Fields</span>
            <Badge variant="outline" className="text-[10px]">
              {visibleSections.length}
            </Badge>
          </SidebarGroupLabel>

          <SidebarMenu>
            {visibleSections.map((section) => {
              const progress = progressBySection[section.id];
              const status = progress?.status ?? "empty";
              const isActive = section.id === activeId;
              const hasPendingAi = pendingSet.has(section.id);

              return (
                <SidebarMenuItem key={section.id}>
                  <SidebarMenuButton
                    isActive={isActive}
                    onClick={() => onNavigate(section.id)}
                    type="button"
                    className="justify-between gap-2 pr-2"
                    aria-current={isActive ? "page" : undefined}
                    title={isActive ? "Current section" : undefined}
                    aria-label={
                      isActive
                        ? `${section.label}, current section`
                        : section.label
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
                              className="h-5 gap-0.5 px-1 font-mono text-[10px] font-bold uppercase tracking-tight"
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
                            Pending AI suggestion — open section to review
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
