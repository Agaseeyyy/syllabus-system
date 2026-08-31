"use client";

import { useRef, useState, useEffect, useMemo } from "react";
import { cn } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type {
  TemplateConfiguration,
  TemplateStructure,
} from "@/modules/templates/types/template-structure";
import { useStructureConfigPanel } from "@/modules/templates/hooks/use-structure-config-panel";
import { StructureConfigWorkspace } from "./structure-config-workspace";
import { Button } from "@/shared/components/ui/button";
import { Braces, Code, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { ScrollArea } from "@/shared/components/ui/scroll-area";

export type StructureConfigPanelState = {
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
};

type StructureConfigPanelProps = TemplateConfiguration & {
  className?: string;
  defaultFields?: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  onStateChange?: (state: StructureConfigPanelState) => void;
  /** Sheet-level overrides (e.g. review-screen removals) merged into the emitted structure. */
  structureOverrides?: Partial<TemplateStructure>;
  onReclassifyVariableToLoop?: (variable: TemplateStructure["variables"][number]) => void;
  onReclassifyVariableToStatic?: (variableName: string) => void;
  onReclassifyVariableToRemove?: (variableName: string) => void;
  onSpotClassifyVariable?: (variable: TemplateStructure["variables"][number]) => void;
  onReclassifyLoopToField?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyLoopToStatic?: (loop: TemplateStructure["loops"][number]) => void;
  onReclassifyLoopToRemove?: (loop: TemplateStructure["loops"][number]) => void;
  onEditLoop?: (loop: TemplateStructure["loops"][number]) => void;
  onSpotClassifyLoop?: (loop: TemplateStructure["loops"][number]) => void;
  spotClassifyingBlockId?: string | null;
};

export function StructureConfigPanel({
  structure: initialStructure,
  lockedFields: initialLockedFields,
  defaultFields: initialDefaultFields,
  previousLockedFields,
  className,
  onStateChange,
  structureOverrides,
  onReclassifyVariableToLoop,
  onReclassifyVariableToStatic,
  onReclassifyVariableToRemove,
  onSpotClassifyVariable,
  onReclassifyLoopToField,
  onReclassifyLoopToStatic,
  onReclassifyLoopToRemove,
  onEditLoop,
  onSpotClassifyLoop,
  spotClassifyingBlockId,
}: StructureConfigPanelProps) {
  const effectiveInputStructure = useMemo<TemplateStructure>(() => {
    const base = (initialStructure as TemplateStructure | undefined) ?? { variables: [], loops: [] };
    if (!structureOverrides) return base;
    return {
      ...base,
      variables: structureOverrides.variables ?? base.variables ?? [],
      loops: structureOverrides.loops ?? base.loops ?? [],
      removeBlocks: structureOverrides.removeBlocks ?? base.removeBlocks ?? [],
    };
  }, [initialStructure, structureOverrides]);

  const {
    structure,
    lockedFields,
    defaultFields,
    activeTab,
    setActiveTab,
    loopPages,
    setLoopPage,
    toggleVariableLock,
    handleFieldValueChange,
    toggleLoopFieldLock,
    handleLoopItemValueChange,
    addLoopItem,
    addLoopChild,
    removeLoopItem,
    toggleVariableAiEnabled,
    updateVariableAiPromptHint,
    toggleLoopAiEnabled,
    updateLoopAiPromptHint,
  } = useStructureConfigPanel({
    initialStructure: effectiveInputStructure,
    initialLockedFields: initialLockedFields as LockedFieldsState | undefined,
    initialDefaultFields,
  });

  const variablesLockedCount = (structure.variables ?? []).filter((v) => v.locked).length;

  const onStateChangeRef = useRef(onStateChange);
  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  });

  // Sheet-level overrides (review-screen removals, manual map-as-loop loops)
  // live OUTSIDE the panel's internal structure. The hidden form input merges
  // them, but onStateChange emitted only the panel structure — so any manual
  // action written to configState was later overwritten by a panel emission
  // (and the accordion never showed a just-mapped loop). Keep the latest
  // overrides in a ref and merge them into every emission so configState stays
  // the single source of truth.
  const structureOverridesRef = useRef(structureOverrides);
  useEffect(() => {
    structureOverridesRef.current = structureOverrides;
  });

  const lastEmittedRef = useRef<string>("");
  useEffect(() => {
    const payload = {
      structure: { ...structure, ...structureOverridesRef.current },
      lockedFields,
      defaultFields,
    };
    const payloadJson = JSON.stringify(payload);
    if (lastEmittedRef.current !== payloadJson) {
      lastEmittedRef.current = payloadJson;
      onStateChangeRef.current?.(payload);
    }
  }, [structure, lockedFields, defaultFields]);

  // ScrollArea Root ref tracking and indicators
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
    <div
      className={cn(
        "flex flex-col flex-1 border rounded-xl bg-card/30 overflow-hidden divide-y min-h-0",
        className,
      )}
    >
      <input
        type="hidden"
        name="structure"
        value={JSON.stringify({ ...structure, ...structureOverrides })}
      />
      <input
        type="hidden"
        name="lockedFields"
        value={JSON.stringify(lockedFields)}
      />
      <input
        type="hidden"
        name="defaultFields"
        value={JSON.stringify(defaultFields)}
      />

      {/* Horizontal Top Navigation Tabs Wrapper */}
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
              variant={activeTab === "variables" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setActiveTab("variables")}
              className="gap-2 shrink-0 select-none"
            >
              <Braces className="size-4" />
              <span>Global Fields</span>
              {variablesLockedCount > 0 && (
                <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-xs font-semibold text-primary">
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

              // sectionTitle carries the roman-numeral prefix the template intends
              // ("III. COURSE OUTLINE AND TIMEFRAME"); a single-loop table never
              // hits deriveTableGroupLabel (that only runs on a 2nd-loop merge),
              // so the FIRST loop of every group must read sectionTitle itself.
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
                    variant={isTabActive ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setActiveTab(group.primaryName)}
                    className="gap-2 shrink-0 select-none"
                  >
                    <Code className="size-4" />
                    <span>{group.label}</span>
                    {group.lockedCount > 0 && (
                      <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-xs font-semibold text-primary">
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

      {/* Active Tab Workspace Panel */}
      <div className="flex-1 min-h-0 bg-background/50 flex flex-col">
        <StructureConfigWorkspace
          activeTab={activeTab}
          structure={structure}
          lockedFields={lockedFields}
          previousLockedFields={previousLockedFields}
          loopPages={loopPages}
          setLoopPage={setLoopPage}
          onVariableValueChange={handleFieldValueChange}
          onToggleVariableLock={toggleVariableLock}
          onToggleLoopFieldLock={toggleLoopFieldLock}
          onLoopItemValueChange={handleLoopItemValueChange}
          onAddItem={addLoopItem}
          onAddChild={addLoopChild}
          onRemoveItem={removeLoopItem}
          onToggleVariableAiEnabled={toggleVariableAiEnabled}
          onVariableAiPromptHintChange={updateVariableAiPromptHint}
          onToggleLoopAiEnabled={toggleLoopAiEnabled}
          onLoopAiPromptHintChange={updateLoopAiPromptHint}
          onReclassifyVariableToLoop={onReclassifyVariableToLoop}
          onReclassifyVariableToStatic={onReclassifyVariableToStatic}
          onReclassifyVariableToRemove={onReclassifyVariableToRemove}
          onSpotClassifyVariable={onSpotClassifyVariable}
          onReclassifyLoopToField={onReclassifyLoopToField}
          onReclassifyLoopToStatic={onReclassifyLoopToStatic}
          onReclassifyLoopToRemove={onReclassifyLoopToRemove}
          onEditLoop={onEditLoop}
          onSpotClassifyLoop={onSpotClassifyLoop}
          spotClassifyingBlockId={spotClassifyingBlockId}
        />
      </div>
    </div>
  );
}
