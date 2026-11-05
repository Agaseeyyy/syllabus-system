"use client";

import type { RequirementColumnRole, RequirementRowBinding } from "@syllabus-system/shared";

import type { GradingColumnRole, GradingRowBinding, TemplateSemanticRole, TemplateAlignment } from "@syllabus-system/shared";

import { useState } from "react";
import { Bot, Lock, Unlock } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { WordRibbonToolbar } from "@/shared/components/forms/word-ribbon-toolbar";
import { useTemplateFont } from "@/shared/components/forms/template-font-context";
import {
  cn,
  isSingleTableSection as checkIsSingleTableSection,
} from "@/shared/utils/utils";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import {
  groupManagedSignatoryVariables,
  type TemplateDocumentSection,
} from "@/modules/templates/utils/template-document-sections";
import type { TemplateChoiceList } from "@/modules/templates/types/template-structure";
import { CanvasTableOptionsMenu } from "./template-canvas-primitives";
import { TemplateCanvasVariableCard } from "./template-canvas-variable-card";
import { TemplateCanvasLoopSection } from "./template-canvas-loop-section";

interface TemplateStructureCanvasProps {
  onFieldAlignmentChange?: (fieldName: string, alignment: TemplateAlignment | undefined, loopName?: string) => void;
  onSemanticRoleChange: (id: string, role: TemplateSemanticRole) => void;
  onReferencePurposeChange: (variableName: string, purpose: "bibliography" | "additional") => void;
  section: TemplateDocumentSection | null;
  lockedFields: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  onVariableValueChange: (variableName: string, value: string) => void;
  onToggleVariableLock: (variableName: string, locked: boolean) => void;
  selectionLists: TemplateChoiceList[];
  onVariableChoiceCatalogChange: (variableName: string, catalogKey: string | null) => void;
  onRequirementColumnRoleChange: (loopName: string, fieldName: string, role: RequirementColumnRole) => void;
  onRequirementRowBindingChange: (loopName: string, index: number, binding: RequirementRowBinding) => void;
  onGradingRowBindingChange: (loopName: string, index: number, binding: GradingRowBinding) => void;
  onGradingColumnRoleChange: (loopName: string, fieldName: string, role: GradingColumnRole) => void;
  onLoopFieldChoiceCatalogChange: (loopName: string, fieldName: string, catalogKey: string | null) => void;
  onToggleVariableAiEnabled?: (variableName: string, enabled: boolean) => void;
  onVariableAiPromptHintChange?: (variableName: string, promptHint: string) => void;
  onToggleLoopFieldLock: (loopName: string, fieldName: string, locked: boolean) => void;
  onSetAllLoopFieldsLock: (loopName: string, locked: boolean) => void;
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
  onSemanticRoleChange,
  onReferencePurposeChange,
  onFieldAlignmentChange,
  lockedFields,
  previousLockedFields,
  onVariableValueChange,
  onToggleVariableLock,
  selectionLists,
  onVariableChoiceCatalogChange,
  onGradingColumnRoleChange,
  onGradingRowBindingChange,
  onRequirementColumnRoleChange,
  onRequirementRowBindingChange,
  onLoopFieldChoiceCatalogChange,
  onToggleVariableAiEnabled,
  onVariableAiPromptHintChange,
  onToggleLoopFieldLock,
  onSetAllLoopFieldsLock,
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

  const sectionFields = section
    ? [...section.variables, ...section.loops.flatMap((loop) => loop.fields ?? [])]
    : [];
  const hasMappedFields = sectionFields.some((field) => Boolean(field.valueSource));
  const isAllSectionLocked =
    Boolean(section && section.lockedCount === section.totalCount && section.totalCount > 0);
  const sectionSummary = section
    ? [
        section.autoFilledCount > 0 && `${section.autoFilledCount} auto-filled`,
        section.listChoiceCount > 0 && `${section.listChoiceCount} picked from a list`,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const visibleVariables = section ? groupManagedSignatoryVariables(section.variables) : [];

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
      onSetAllLoopFieldsLock(l.name, lock);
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
  const renderVariableCard = (
    variable: TemplateDocumentSection["variables"][number],
    includesDesignation = false,
    displayLabel?: string | null,
  ) => (
    <TemplateCanvasVariableCard
      key={variable.name}
      variable={variable}
      onSemanticRoleChange={onSemanticRoleChange}
      onReferencePurposeChange={onReferencePurposeChange}
      onFieldAlignmentChange={onFieldAlignmentChange}
      displayLabel={displayLabel}
      includesDesignation={includesDesignation}
      lockedFields={lockedFields}
      previousLockedFields={previousLockedFields}
      activeCellKey={activeCellKey}
      onActivateCell={(key) => setActiveCellKey(key)}
      onDeactivateCell={() => setActiveCellKey(null)}
      fontFamily={fontFamily}
      onVariableValueChange={onVariableValueChange}
      onToggleVariableLock={onToggleVariableLock}
      selectionLists={selectionLists}
      onVariableChoiceCatalogChange={onVariableChoiceCatalogChange}
      onToggleVariableAiEnabled={onToggleVariableAiEnabled}
      onVariableAiPromptHintChange={onVariableAiPromptHintChange}
      onReclassifyVariableToLoop={onReclassifyVariableToLoop}
      onReclassifyVariableToStatic={onReclassifyVariableToStatic}
      onSpotClassifyVariable={onSpotClassifyVariable}
      onRemoveVariable={onRemoveVariable}
      spotClassifyingBlockId={spotClassifyingBlockId}
    />
  );

  return (
    <div className={cn("@container flex flex-1 flex-col min-h-0 bg-background overflow-hidden", className)}>
      {/* Top MS Word-Style Formatting Ribbon (Dedicated purely to text formatting & editing cursor context) */}
      <WordRibbonToolbar />

      {/* Main Document Canvas */}
      <ScrollArea className="flex-1 min-h-0 overflow-hidden">
        <div className="w-full max-w-7xl 2xl:max-w-400 mx-auto p-4 @lg:p-6 @3xl:p-8 flex flex-col gap-6">
          {/* Section Heading with Integrated Batch Actions & View Switcher */}
          <div className="flex flex-col @4xl:flex-row @4xl:items-center @4xl:justify-between gap-3 border-b pb-3.5">
            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                {section.title}
              </h2>
              <p className="text-xs text-muted-foreground">
                Auto-filled fields ignore uploaded samples and use program/course records or grading
                rules. List fields use their assigned settings options.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Badge variant="secondary" size="pill" className="cursor-default">
                {sectionSummary}
              </Badge>

              {/* Batch Actions for Multi-Item Sections (or tables with columns) */}
              {section.totalCount > 1 && !hasMappedFields && (
                <>
                  <Button
                    type="button"
                    variant="outline-toggle"
                    size="sm"
                    data-state={isAllSectionLocked ? "on" : "off"}
                    onClick={() => handleSectionLockAll(!isAllSectionLocked)}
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
                      variant="outline-toggle"
                      size="sm"
                      data-state={isAllSectionAiEnabled ? "on" : "off"}
                      onClick={() => handleSectionAiAll(!isAllSectionAiEnabled)}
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

          {/* 1. Form Variables in this Section - Auto-Adjusting Grid.
              Folds 3→2→1 late (896px/672px) so cards stay roomy when the
              preview pane squeezes the canvas. */}
          {section.variables.length > 0 && (
            <div className="grid grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 gap-3.5 @xl:gap-4">
              {visibleVariables.map(({ variable, designation }) =>
                renderVariableCard(variable, Boolean(designation)),
              )}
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
                    onSemanticRoleChange={onSemanticRoleChange}
                    onFieldAlignmentChange={onFieldAlignmentChange}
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
                    selectionLists={selectionLists}
                    onGradingColumnRoleChange={onGradingColumnRoleChange}
                    onGradingRowBindingChange={onGradingRowBindingChange}
                    onRequirementColumnRoleChange={onRequirementColumnRoleChange}
                    onRequirementRowBindingChange={onRequirementRowBindingChange}
                    onLoopFieldChoiceCatalogChange={onLoopFieldChoiceCatalogChange}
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
