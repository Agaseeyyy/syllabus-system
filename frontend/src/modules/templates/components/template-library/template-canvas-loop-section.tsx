"use client";

import type { RequirementColumnRole, RequirementRowBinding } from "@syllabus-system/shared";

import type { GradingColumnRole, GradingRowBinding, TemplateSemanticRole, TemplateAlignment } from "@syllabus-system/shared";

import type { Dispatch, SetStateAction } from "react";
import { Bot, Table as TableIcon } from "lucide-react";
import { cn, isTableLabelRedundant } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import { FocusCardStepper } from "@/shared/components/workspace/focus-card-stepper";
import { Input } from "@/shared/components/ui/input";
import { Collapsible } from "@/shared/components/ui/collapsible";
import { Badge } from "@/shared/components/ui/badge";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import { CanvasTableOptionsMenu, type CanvasLoopCellProps, type CanvasLoopViewProps } from "./template-canvas-primitives";
import { LoopGridView } from "./loop-grid-view";
import { LoopStepperView } from "./loop-stepper-view";
import { TemplateTableMappings, TemplateTableMappingsTrigger, getPolicyCellPlaceholder } from "./template-table-mappings";

type CanvasLoop = TemplateDocumentSection["loops"][number];

interface TemplateCanvasLoopSectionProps extends CanvasLoopCellProps {
  onFieldAlignmentChange?: (fieldName: string, alignment: TemplateAlignment | undefined, loopName?: string) => void;
  onSemanticRoleChange: (id: string, role: TemplateSemanticRole) => void;
  loop: CanvasLoop;
  onRequirementColumnRoleChange: (loopName: string, fieldName: string, role: RequirementColumnRole) => void;
  onRequirementRowBindingChange: (loopName: string, index: number, binding: RequirementRowBinding) => void;
  onGradingRowBindingChange: (loopName: string, index: number, binding: GradingRowBinding) => void;
  onGradingColumnRoleChange: (loopName: string, fieldName: string, role: GradingColumnRole) => void;
  sectionTitle: string;
  isSingleTableSection: boolean;
  items: Record<string, unknown>[];
  loopViewModes: Record<string, "grid" | "stepper">;
  setLoopViewModes: Dispatch<SetStateAction<Record<string, "grid" | "stepper">>>;
  loopActiveIndex: Record<string, number>;
  onLoopAiPromptHintChange?: (loopName: string, promptHint: string) => void;
  onReclassifyLoopToVariable?: (loopName: string) => void;
  onReclassifyLoopToStatic?: (loopName: string) => void;
  onSpotClassifyLoop?: (loopName: string) => void;
  onRemoveLoop?: (loopName: string) => void;
  spotClassifyingBlockId?: string | null;
}

export function TemplateCanvasLoopSection({
  loop,
  onSemanticRoleChange,
  onFieldAlignmentChange,
  selectionLists,
  onGradingColumnRoleChange,
  onGradingRowBindingChange,
  onRequirementColumnRoleChange,
  onRequirementRowBindingChange,
  onLoopFieldChoiceCatalogChange,
  sectionTitle,
  isSingleTableSection,
  items,
  loopViewModes,
  setLoopViewModes,
  loopActiveIndex,
  setLoopActiveIndex,
  activeCellKey,
  onActivateCell,
  onDeactivateCell,
  fontFamily,
  onToggleLoopFieldLock,
  onLoopItemValueChange,
  onAddItem,
  onRemoveItem,
  onLoopAiPromptHintChange,
  onReclassifyLoopToVariable,
  onReclassifyLoopToStatic,
  onSpotClassifyLoop,
  onRemoveLoop,
  spotClassifyingBlockId,
}: TemplateCanvasLoopSectionProps) {
  const isPolicyTable = loop.binding === "grading_system" ||
    (loop.binding === "course_requirements" && loop.valueSource === "calendar");
  if (isPolicyTable) items = loop.templateRows ?? loop.exampleRows ?? [];

  const isAiEnabled = loop.aiConfig?.enabled !== false;
  const nonSpecialCols = (loop.fields ?? []).filter(
    (f) => !f.name.startsWith("show_"),
  );
  const programStandardFields = nonSpecialCols.filter(
    (field) => field.valueSource === "program" && ["program_outcomes", "program_indicators"].includes(field.binding ?? ""),
  );
  const isProgramStandardsLoop =
    programStandardFields.length > 0 && programStandardFields.length === nonSpecialCols.length;
  const lockedColumns = nonSpecialCols.filter((f) => f.locked);
  const editableColumns = nonSpecialCols.filter((f) => !f.locked);
  const viewMode = loopViewModes[loop.name] ?? "stepper";
  const activeRowIndex = Math.min(
    Math.max(0, loopActiveIndex[loop.name] ?? 0),
    Math.max(0, items.length - 1)
  );

  const isRedundant = isTableLabelRedundant(
    sectionTitle,
    loop.label || toHeaderCase(loop.name),
    loop.name,
    isSingleTableSection
  );

  const viewProps = {
    loop,
    cellPlaceholder: isPolicyTable ? (index, field) => getPolicyCellPlaceholder(loop, index, field) : undefined,
    selectionLists,
    onLoopFieldChoiceCatalogChange,
    items,
    nonSpecialCols,
    lockedColumns,
    editableColumns,
    activeRowIndex,
    activeCellKey,
    fontFamily,
    setLoopActiveIndex,
    onActivateCell,
    onDeactivateCell,
    onToggleLoopFieldLock,
    onLoopItemValueChange,
    onAddItem,
    onRemoveItem,
  } satisfies CanvasLoopViewProps;

  const promptField =
    !isPolicyTable && !isProgramStandardsLoop && isAiEnabled && onLoopAiPromptHintChange ? (
      <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-dashed border-primary/30 bg-primary/5 px-3 py-1.5 text-xs">
        <Bot className="size-3.5 text-primary shrink-0" />
        <span className="text-xs font-medium text-primary shrink-0">Table AI Prompt:</span>
        <Input
          type="text"
          value={loop.aiConfig?.promptHint ?? ""}
          onChange={(e) => onLoopAiPromptHintChange(loop.name, e.target.value)}
          placeholder="Instructions for AI table generation (e.g. Generate 18-week topic schedule with contact hours)..."
          className="min-w-0 flex-1"
        />
      </div>
    ) : null;

  return (
    <Collapsible>
    <div
      className={cn(
        "flex flex-col gap-3.5",
        !isRedundant &&
          "rounded-lg border border-border/80 bg-card/60 p-4 shadow-2xs"
      )}
    >
      {/* Table Title, View Switcher & Options (Only rendered when not redundant) */}
      {!isRedundant && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <TableIcon className="size-4 shrink-0" />
            <h3 className="text-base font-bold text-foreground">
              {loop.label || toHeaderCase(loop.name)}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <CanvasTableOptionsMenu
              loopName={loop.name}
              disabled={Boolean(spotClassifyingBlockId)}
              onSpotClassifyLoop={onSpotClassifyLoop}
              onReclassifyLoopToVariable={onReclassifyLoopToVariable}
              onReclassifyLoopToStatic={onReclassifyLoopToStatic}
              onRemoveLoop={onRemoveLoop}
            />
          </div>
        </div>
      )}

      {/* Unified Loop Toolbar: the AI prompt sits inline on the left and the
          view toggle, row navigation and add/remove sit on the right. At 0 rows
          the toolbar is hidden, so the prompt renders as its own row. */}
      {isProgramStandardsLoop ? (
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">Filled from program standards</p>
            <div className="flex items-center gap-2">
              <TemplateTableMappingsTrigger />
              <Badge variant="outline" size="pill">Auto-filled</Badge>
            </div>
          </div>
          <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">
            Faculty select program outcomes during syllabus creation. The system adds each selected outcome and its linked program indicators. Uploaded examples and their row count are not reused.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {programStandardFields.map((field) => (
              <span key={field.name} className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground">
                {field.label || toHeaderCase(field.name)}
              </span>
            ))}
          </div>
        </div>
      ) : items.length > 0 ? (
        <FocusCardStepper
          viewMode={viewMode}
          onViewModeChange={(mode) =>
            setLoopViewModes((prev) => ({ ...prev, [loop.name]: mode }))
          }
          activeIndex={activeRowIndex}
          totalCount={items.length}
          onNavigate={(idx) =>
            setLoopActiveIndex((prev) => ({ ...prev, [loop.name]: idx }))
          }
          onAddRow={() => {
            onAddItem(loop.name);
            setLoopActiveIndex((prev) => ({
              ...prev,
              [loop.name]: items.length,
            }));
          }}
          onRemoveRow={isPolicyTable ? undefined : (idx) => onRemoveItem(loop.name, [idx])}
          canAddRow={!isPolicyTable && lockedColumns.length > 0}
          showEntryLabel={false}
          inlineContent={promptField}
          extraControls={<TemplateTableMappingsTrigger />}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">{promptField}<TemplateTableMappingsTrigger /></div>
      )}

        <TemplateTableMappings loop={loop} onSemanticRoleChange={onSemanticRoleChange}
          onFieldAlignmentChange={onFieldAlignmentChange}
          onRequirementColumnRoleChange={onRequirementColumnRoleChange}
          onRequirementRowBindingChange={onRequirementRowBindingChange}
          onGradingColumnRoleChange={onGradingColumnRoleChange}
          onGradingRowBindingChange={onGradingRowBindingChange} />
      {!isProgramStandardsLoop &&
        (viewMode === "stepper" ? (
          <LoopStepperView {...viewProps} />
        ) : (
          <LoopGridView {...viewProps} />
        ))}
    </div>
    </Collapsible>
  );
}
