"use client";

import { useMemo, useState } from "react";
import {
  FileText,
  Table as TableIcon,
  Search,
  Lock,
  ChevronRight,
} from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { cn } from "@/shared/utils/utils";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";

interface TemplateStructureSidebarProps {
  sections: TemplateDocumentSection[];
  activeSectionId: string;
  onSelectSection: (sectionId: string) => void;
  className?: string;
}

export function TemplateStructureSidebar({
  sections,
  activeSectionId,
  onSelectSection,
  className,
}: TemplateStructureSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");

  const totalLocked = useMemo(() => {
    return sections.reduce((acc, s) => acc + s.lockedCount, 0);
  }, [sections]);

  const totalFields = useMemo(() => {
    return sections.reduce((acc, s) => acc + s.totalCount, 0);
  }, [sections]);

  const filteredSections = useMemo(() => {
    if (!searchQuery.trim()) return sections;
    const q = searchQuery.toLowerCase();
    return sections.filter((s) => {
      if (s.title.toLowerCase().includes(q)) return true;
      const matchVar = s.variables.some(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          (v.label && v.label.toLowerCase().includes(q)),
      );
      const matchLoop = s.loops.some(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          (l.label && l.label.toLowerCase().includes(q)) ||
          (l.fields ?? []).some((f) => f.name.toLowerCase().includes(q)),
      );
      return matchVar || matchLoop;
    });
  }, [sections, searchQuery]);

  const activeSection = useMemo(() => {
    return (
      sections.find((s) => s.id === activeSectionId) ??
      sections[0] ??
      null
    );
  }, [sections, activeSectionId]);

  return (
    <aside
      className={cn(
        "flex w-72 lg:w-80 shrink-0 flex-col border-r bg-card/40 overflow-hidden",
        className,
      )}
    >
      {/* Top Sidebar Header & Stats */}
      <div className="flex flex-col gap-3 p-3.5 border-b bg-card shrink-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <h3 className="text-xs font-semibold text-foreground truncate">
            Document Sections
          </h3>
          <span className="text-[11px] text-muted-foreground font-medium shrink-0">
            {totalLocked} locked · {totalFields - totalLocked} editable
          </span>
        </div>

        {/* Search Sections */}
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search sections or fields..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-8 text-xs bg-background"
          />
        </div>
      </div>

      {/* Sections List */}
      <ScrollArea className="flex-1 min-h-0 w-full">
        <div className="flex flex-col gap-1 p-2 w-full min-w-0">
          {filteredSections.map((section) => {
            const isActive = section.id === activeSection?.id;
            const hasTable = section.loops.length > 0;
            const hasVars = section.variables.length > 0;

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
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground border border-transparent",
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                  <div
                    className={cn(
                      "size-6 rounded-md flex items-center justify-center shrink-0 transition-colors",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground group-hover:text-foreground",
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
                    <span className="text-[11px] text-muted-foreground truncate leading-tight mt-0.5">
                      {section.variables.length > 0
                        ? `${section.variables.length} field${section.variables.length > 1 ? "s" : ""}`
                        : ""}
                      {section.variables.length > 0 && section.loops.length > 0 ? " · " : ""}
                      {section.loops.length > 0
                        ? `${section.loops.length} table${section.loops.length > 1 ? "s" : ""}`
                        : ""}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 pl-1">
                  {section.lockedCount > 0 && (
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 border-primary/30 text-primary bg-primary/10 gap-0.5 font-medium"
                    >
                      <Lock className="size-2.5" />
                      {section.lockedCount}
                    </Badge>
                  )}
                  <ChevronRight
                    className={cn(
                      "size-3.5 transition-transform shrink-0",
                      isActive ? "text-primary translate-x-0.5" : "text-muted-foreground/40 group-hover:text-foreground/70",
                    )}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </ScrollArea>
    </aside>
  );
}
