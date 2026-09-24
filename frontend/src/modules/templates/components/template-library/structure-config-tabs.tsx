"use client";

import { useEffect, useRef, useState } from "react";
import { toHeaderCase } from "js-convert-case";
import { Braces, Table, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import { cn } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import { ScrollArea } from "@/shared/components/ui/scroll-area";

type StructureConfigTabsProps = {
  structure: TemplateStructure;
  activeTab: string;
  setActiveTab: (tab: string) => void;
};

// Horizontal tab strip for the panel: a Global Fields tab plus one tab per
// table group, with edge-scroll indicators.
export function StructureConfigTabs({
  structure,
  activeTab,
  setActiveTab,
}: StructureConfigTabsProps) {
  const variablesLockedCount = (structure.variables ?? []).filter((v) => v.locked).length;

  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);

  useEffect(() => {
    const el = scrollAreaRef.current?.querySelector('[data-slot="scroll-area-viewport"]');
    if (!el) return;

    let frameId: number;
    const checkScroll = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 2;
      setShowLeftArrow((prev) => (prev !== left ? left : prev));
      setShowRightArrow((prev) => (prev !== right ? right : prev));
    };

    const handleScroll = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(checkScroll);
    };

    // Defer the initial check so state updates run outside the effect's
    // synchronous commit phase (avoids cascading render warnings).
    frameId = requestAnimationFrame(checkScroll);
    el.addEventListener("scroll", handleScroll);
    window.addEventListener("resize", handleScroll);

    const observer = new MutationObserver(handleScroll);
    observer.observe(el, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(frameId);
      el.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
      observer.disconnect();
    };
    // activeTab re-runs the initial check so arrows update on tab toggles.
  }, [structure, activeTab]);

  const handleScrollClick = (direction: "left" | "right") => {
    const el = scrollAreaRef.current?.querySelector('[data-slot="scroll-area-viewport"]');
    if (!el) return;
    const scrollAmount = 240;
    el.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
    });
  };

  return (
    <div className="relative bg-muted/15 shrink-0 border-b w-full flex items-center group/tabs">
      {/* Left Indicator Arrow */}
      {showLeftArrow && (
        <div className="absolute left-0 top-0 bottom-0 z-10 flex items-center bg-gradient-to-r from-background via-background/95 to-transparent pr-4 pl-1">
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={() => handleScrollClick("left")}
            className="size-7 rounded-full bg-card hover:bg-accent shrink-0 border"
          >
            <ChevronLeftIcon className="size-3.5" />
          </Button>
        </div>
      )}

      {/* ScrollArea tabs container */}
      <ScrollArea
        ref={scrollAreaRef}
        className="w-full"
        orientation="horizontal"
      >
        <div className="flex-1 flex items-center gap-2 px-4 py-2 select-none">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setActiveTab("variables")}
            className={cn(
              "gap-2 shrink-0 select-none rounded-lg px-3 py-1.5 text-xs md:text-sm font-medium transition-all",
              activeTab === "variables"
                ? "bg-background text-foreground shadow-xs font-semibold border border-border"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
          >
            <Braces className={cn("size-4", activeTab === "variables" ? "text-primary" : "text-muted-foreground")} />
            <span>Global Fields</span>
            {variablesLockedCount > 0 && (
              <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-xs font-bold text-primary">
                {variablesLockedCount}
              </span>
            )}
          </Button>

          {(() => {
            const deriveTableGroupLabel = (loops: typeof structure.loops): string => {
              const sectionTitle = (loops[0]?.source as { sectionTitle?: string } | undefined)?.sectionTitle;
              if (sectionTitle) return sectionTitle;
              return loops[0]?.label || toHeaderCase(loops[0]?.name || "Table Section");
            };

            const labelForLoop = (loop: NonNullable<typeof structure.loops>[number]): string => {
              const sectionTitle = (loop.source as { sectionTitle?: string } | undefined)?.sectionTitle;
              if (sectionTitle) return sectionTitle;
              return loop.label || toHeaderCase(loop.name || "Table Section");
            };

            const tabGroups: Array<{
              key: string;
              primaryName: string;
              label: string;
              loops: typeof structure.loops;
              lockedCount: number;
            }> = [];

            const seenTables = new Map<string, number>();

            for (const loop of structure.loops ?? []) {
              const loopFields = loop.fields ?? [];
              const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;
              if (tableBlockId && tableBlockId.startsWith("tbl_")) {
                const existingIdx = seenTables.get(tableBlockId);
                if (existingIdx !== undefined) {
                  const group = tabGroups[existingIdx];
                  group.loops.push(loop);
                  group.lockedCount += loopFields.filter((f) => f.locked && !f.name.startsWith("show_")).length;
                  group.label = deriveTableGroupLabel(group.loops);
                  continue;
                }
                const lockedCount = loopFields.filter((f) => f.locked && !f.name.startsWith("show_")).length;
                const label = labelForLoop(loop);
                seenTables.set(tableBlockId, tabGroups.length);
                tabGroups.push({
                  key: loop.name,
                  primaryName: loop.name,
                  label,
                  loops: [loop],
                  lockedCount,
                });
              } else {
                const lockedCount = loopFields.filter((f) => f.locked && !f.name.startsWith("show_")).length;
                tabGroups.push({
                  key: loop.name,
                  primaryName: loop.name,
                  label: labelForLoop(loop),
                  loops: [loop],
                  lockedCount,
                });
              }
            }

            return tabGroups.map((group) => {
              const isTabActive = group.loops.some((l) => l.name === activeTab);

              return (
                <Button
                  key={group.key}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveTab(group.primaryName)}
                  className={cn(
                    "gap-2 shrink-0 select-none rounded-lg px-3 py-1.5 text-xs md:text-sm font-medium transition-all",
                    isTabActive
                      ? "bg-background text-foreground shadow-xs font-semibold border border-border"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                  )}
                >
                  <Table className={cn("size-4", isTabActive ? "text-primary" : "text-muted-foreground")} />
                  <span>{group.label}</span>
                  {group.lockedCount > 0 && (
                    <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-xs font-bold text-primary">
                      {group.lockedCount}
                    </span>
                  )}
                </Button>
              );
            });
          })()}
        </div>
      </ScrollArea>

      {/* Right Indicator Arrow */}
      {showRightArrow && (
        <div className="absolute right-0 top-0 bottom-0 z-10 flex items-center bg-gradient-to-l from-background via-background/95 to-transparent pl-4 pr-1">
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={() => handleScrollClick("right")}
            className="size-7 rounded-full bg-card hover:bg-accent shrink-0 border"
          >
            <ChevronRightIcon className="size-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}
