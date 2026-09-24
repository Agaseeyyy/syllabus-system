"use client";

import { useState } from "react";
import { Bot, Layers, LayoutGrid, Lock, Unlock } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { WordRibbonToolbar } from "@/shared/components/forms/active-editor-context";
import { useTemplateFont } from "@/shared/components/forms/template-font-context";
import {
  cn,
  isSingleTableSection as checkIsSingleTableSection,
} from "@/shared/utils/utils";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import { CanvasTableOptionsMenu } from "./template-canvas-primitives";
import { TemplateCanvasVariableCard } from "./template-canvas-variable-card";
import { TemplateCanvasLoopSection } from "./template-canvas-loop-section";

interface TemplateStructureCanvasProps {
  section: TemplateDocumentSection | null;
  lockedFields: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  onVariableValueChange: (variableName: string, value: string) => void;
  onToggleVariableLock: (variableName: string, locked: boolean) => void;
  onToggleVariableAiEnabled?: (variableName: string, enabled: boolean) => void;
  onVariableAiPromptHintChange?: (variableName: string, promptHint: string) => void;
  onToggleLoopFieldLock: (loopName: string, fieldName: string, locked: boolean) => void;
  onToggleLoopAiEnabled?: (loopName: string, enabled: boolean) => void;
  onLoopAiPromptHintChange?: (loopName: string, promptHint: string) => void;
  onLoopItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string, parentPath?: number[]) => void;
  onRemoveItem: (loopName: string, path: number[]) => void;
  onRemoveVariable?: (variableName: string) => void;
  onRemoveLoop?: (loopName: string) => void;
  onReclassifyVariableToLoop?: (variableName: string) => void;
  onReclassifyLoopToVariable?: (loopName: string) => void;
  onReclassifyVariableToStatic?: (variableName: string) => void;
  onReclassifyLoopToStatic?: (loopName: string) => void;
  onSpotClassifyVariable?: (variableName: string) => void;
  onSpotClassifyLoop?: (loopName: string) => void;
  spotClassifyingBlockId?: string | null;
  className?: string;
}

export function TemplateStructureCanvas({
  section,
  lockedFields,
  previousLockedFields,
  onVariableValueChange,
  onToggleVariableLock,
  onToggleVariableAiEnabled,
  onVariableAiPromptHintChange,
  onToggleLoopFieldLock,
  onToggleLoopAiEnabled,
  onLoopAiPromptHintChange,
  onLoopItemValueChange,
  onAddItem,
  onRemoveItem,
  onRemoveVariable,
  onRemoveLoop,
  onReclassifyVariableToLoop,
  onReclassifyLoopToVariable,
  onReclassifyVariableToStatic,
  onReclassifyLoopToStatic,
  onSpotClassifyVariable,
  onSpotClassifyLoop,
  spotClassifyingBlockId,
  className,
}: TemplateStructureCanvasProps) {
  const [activeCellKey, setActiveCellKey] = useState<string | null>(null);
  const fontFamily = useTemplateFont();
  const [loopViewModes, setLoopViewModes] = useState<Record<string, "grid" | "stepper">>({});
  const [loopActiveIndex, setLoopActiveIndex] = useState<Record<string, number>>({});

  const isAllSectionLocked =
    Boolean(section && section.lockedCount === section.totalCount && section.totalCount > 0);

  const isAllSectionAiEnabled = Boolean(
    section &&
      section.variables.every((v) => v.aiConfig?.enabled !== false) &&
      section.loops.every((l) => l.aiConfig?.enabled !== false),
  );

  const hasEditableVars = Boolean(
    section &&
      (section.variables.some((v) => !v.locked) ||
        section.loops.some((l) => (l.fields ?? []).some((f) => !f.locked))),
  );

  const handleSectionLockAll = (lock: boolean) => {
    if (!section) return;
    for (const v of section.variables) {
      onToggleVariableLock(v.name, lock);
    }
    for (const l of section.loops) {
      for (const f of l.fields ?? []) {
        if (!f.name.startsWith("show_")) {
          onToggleLoopFieldLock(l.name, f.name, lock);
        }
      }
    }
  };

  const handleSectionAiAll = (enabled: boolean) => {
    if (!section) return;
    for (const v of section.variables) {
      onToggleVariableAiEnabled?.(v.name, enabled);
    }
    for (const l of section.loops) {
      onToggleLoopAiEnabled?.(l.name, enabled);
    }
  };

  if (!section) {
    return (
      <div className="flex flex-1 items-center justify-center p-12 text-sm text-muted-foreground">
        Select a section from the document outline to view and configure.
      </div>
    );
  }

  const isSingleTableSection = checkIsSingleTableSection(section);
  const singleLoop = isSingleTableSection ? section.loops[0] : null;
  const singleLoopViewMode = singleLoop
    ? (loopViewModes[singleLoop.name] ?? "stepper")
    : "stepper";

  return (
    <div className={cn("@container flex flex-1 flex-col min-h-0 bg-background overflow-hidden", className)}>
      {/* Top MS Word-Style Formatting Ribbon (Dedicated purely to text formatting & editing cursor context) */}
      <WordRibbonToolbar />

      {/* Main Document Canvas */}
      <ScrollArea className="flex-1 min-h-0 overflow-hidden">
        <div className="w-full max-w-7xl 2xl:max-w-[1600px] mx-auto p-4 @lg:p-6 @3xl:p-8 flex flex-col gap-6">
          {/* Section Heading with Integrated Batch Actions & View Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3.5">
            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                {section.title}
              </h2>
              <p className="text-xs text-muted-foreground">
                Configure standard institutional content for this section.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Single Table View Switcher (Focus Card vs Grid) */}
              {isSingleTableSection && singleLoop && (
                <div className="inline-flex items-center rounded-md border border-input bg-muted/40 p-0.5 text-xs select-none mr-1">
                  <button
                    type="button"
                    onClick={() =>
                      setLoopViewModes((prev) => ({
                        ...prev,
                        [singleLoop.name]: "stepper",
                      }))
                    }
                    className={cn(
                      "flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-all cursor-pointer",
                      singleLoopViewMode === "stepper"
                        ? "bg-background text-foreground shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    title="Focus Stepper Card View"
                  >
                    <Layers className="size-3" />
                    <span>Focus Card</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLoopViewModes((prev) => ({
                        ...prev,
                        [singleLoop.name]: "grid",
                      }))
                    }
                    className={cn(
                      "flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-all cursor-pointer",
                      singleLoopViewMode === "grid"
                        ? "bg-background text-foreground shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    title="Table Grid View"
                  >
                    <LayoutGrid className="size-3" />
                    <span>Grid</span>
                  </button>
                </div>
              )}

              <Badge variant="secondary" className="text-xs font-medium px-2.5 py-1 cursor-default">
                {section.lockedCount} fixed · {section.totalCount - section.lockedCount} editable
              </Badge>

              {/* Batch Actions for Multi-Item Sections (or tables with columns) */}
              {section.totalCount > 1 && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleSectionLockAll(!isAllSectionLocked)}
                    className={cn(
                      "h-7 px-2.5 text-xs font-medium cursor-pointer gap-1.5 transition-colors",
                      isAllSectionLocked
                        ? "bg-primary/10 border-primary/30 text-primary hover:bg-primary/15"
                        : "hover:bg-muted"
                    )}
                    title={isAllSectionLocked ? "Unlock all fields in this section" : "Lock all fields in this section as institutional defaults"}
                  >
                    {isAllSectionLocked ? (
                      <>
                        <Unlock className="size-3 text-muted-foreground" />
                        <span>Unlock All</span>
                      </>
                    ) : (
                      <>
                        <Lock className="size-3 text-primary" />
                        <span>Lock All</span>
                      </>
                    )}
                  </Button>

                  {onToggleVariableAiEnabled && hasEditableVars && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleSectionAiAll(!isAllSectionAiEnabled)}
                      className={cn(
                        "h-7 px-2.5 text-xs font-medium cursor-pointer gap-1.5 transition-colors",
                        isAllSectionAiEnabled
                          ? "bg-primary/10 border-primary/30 text-primary hover:bg-primary/15"
                          : "hover:bg-muted"
                      )}
                      title={isAllSectionAiEnabled ? "Disable AI generation for all fields in this section" : "Enable AI Assistance SAM for all editable fields in this section"}
                    >
                      <Bot className="size-3.5 text-primary" />
                      <span>{isAllSectionAiEnabled ? "Disable AI All" : "Enable AI All"}</span>
                    </Button>
                  )}
                </>
              )}

              {/* Table Options Menu for Single Table Sections */}
              {isSingleTableSection && singleLoop && (
                <CanvasTableOptionsMenu
                  loopName={singleLoop.name}
                  disabled={Boolean(spotClassifyingBlockId)}
                  onSpotClassifyLoop={onSpotClassifyLoop}
                  onReclassifyLoopToVariable={onReclassifyLoopToVariable}
                  onReclassifyLoopToStatic={onReclassifyLoopToStatic}
                  onRemoveLoop={onRemoveLoop}
                />
              )}
            </div>
          </div>

          {/* 1. Form Variables in this Section - Auto-Adjusting 3-Column Grid */}
          {section.variables.length > 0 && (
            <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-3.5 @xl:gap-4">
              {section.variables.map((variable) => (
                <TemplateCanvasVariableCard
                  key={variable.name}
                  variable={variable}
                  lockedFields={lockedFields}
                  previousLockedFields={previousLockedFields}
                  activeCellKey={activeCellKey}
                  onActivateCell={(key) => setActiveCellKey(key)}
                  onDeactivateCell={() => setActiveCellKey(null)}
                  fontFamily={fontFamily}
                  onVariableValueChange={onVariableValueChange}
                  onToggleVariableLock={onToggleVariableLock}
                  onToggleVariableAiEnabled={onToggleVariableAiEnabled}
                  onVariableAiPromptHintChange={onVariableAiPromptHintChange}
                  onReclassifyVariableToLoop={onReclassifyVariableToLoop}
                  onReclassifyVariableToStatic={onReclassifyVariableToStatic}
                  onSpotClassifyVariable={onSpotClassifyVariable}
                  onRemoveVariable={onRemoveVariable}
                  spotClassifyingBlockId={spotClassifyingBlockId}
                />
              ))}
            </div>
          )}

          {/* 2. Tables / Loops in this Section - Full Width */}
          {section.loops.length > 0 && (
            <div className="flex flex-col gap-6">
              {section.loops.map((loop) => {
                const rawItems = lockedFields[loop.name];
                const items: Record<string, unknown>[] = Array.isArray(rawItems)
                  ? rawItems
                  : [];
                return (
                  <TemplateCanvasLoopSection
                    key={loop.name}
                    loop={loop}
                    sectionTitle={section.title}
                    isSingleTableSection={isSingleTableSection}
                    items={items}
                    loopViewModes={loopViewModes}
                    setLoopViewModes={setLoopViewModes}
                    loopActiveIndex={loopActiveIndex}
                    setLoopActiveIndex={setLoopActiveIndex}
                    activeCellKey={activeCellKey}
                    onActivateCell={(key) => setActiveCellKey(key)}
                    onDeactivateCell={() => setActiveCellKey(null)}
                    fontFamily={fontFamily}
                    onToggleLoopFieldLock={onToggleLoopFieldLock}
                    onLoopItemValueChange={onLoopItemValueChange}
                    onAddItem={onAddItem}
                    onRemoveItem={onRemoveItem}
                    onLoopAiPromptHintChange={onLoopAiPromptHintChange}
                    onReclassifyLoopToVariable={onReclassifyLoopToVariable}
                    onReclassifyLoopToStatic={onReclassifyLoopToStatic}
                    onSpotClassifyLoop={onSpotClassifyLoop}
                    onRemoveLoop={onRemoveLoop}
                    spotClassifyingBlockId={spotClassifyingBlockId}
                  />
                );
              })}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
