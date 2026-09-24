"use client";

import { Braces, MoreHorizontal, Table } from "lucide-react";
import { toHeaderCase } from "js-convert-case";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import { Button } from "@/shared/components/ui/button";
import { GlobalVariablesTab } from "./structure-config-variables-tab";
import { LoopWorkspaceEditor } from "./structure-config-loop-editor";
import { StructureConfigTableOptionsMenu } from "./structure-config-table-options-menu";

/** Reclassification + spot-classify callbacks the configure page threads
 * through StructureConfigPanel; exported so the panel and workspace share one
 * definition instead of copying the block. */
export type StructureConfigClassifyProps = {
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

type StructureConfigWorkspaceProps = StructureConfigClassifyProps & {
  activeTab: string;
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  loopPages: Record<string, number>;
  setLoopPage: (loopName: string, page: number) => void;
  onVariableValueChange: (variableName: string, value: string) => void;
  onToggleVariableLock: (variableName: string, locked: boolean) => void;
  onToggleLoopFieldLock: (
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) => void;
  onLoopItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string) => void;
  onAddChild: (loopName: string, itemPath: number[]) => void;
  onRemoveItem: (loopName: string, itemPath: number[]) => void;
  onToggleVariableAiEnabled?: (variableName: string, enabled: boolean) => void;
  onVariableAiPromptHintChange?: (variableName: string, promptHint: string) => void;
  onToggleLoopAiEnabled?: (loopName: string, enabled: boolean) => void;
  onLoopAiPromptHintChange?: (loopName: string, promptHint: string) => void;
};

// ─── Workspace Root Container ──────────────────────────────────────────────
export function StructureConfigWorkspace(props: StructureConfigWorkspaceProps) {
  const { activeTab, structure, lockedFields, previousLockedFields } = props;

  if (activeTab === "variables") {
    return (
      <GlobalVariablesTab
        variables={structure.variables ?? []}
        sectionOrder={structure.sectionOrder}
        lockedFields={lockedFields ?? {}}
        previousLockedFields={previousLockedFields}
        onValueChange={props.onVariableValueChange}
        onToggleLock={props.onToggleVariableLock}
        onToggleAiEnabled={props.onToggleVariableAiEnabled}
        onAiPromptHintChange={props.onVariableAiPromptHintChange}
        onReclassifyVariableToLoop={props.onReclassifyVariableToLoop}
        onReclassifyVariableToStatic={props.onReclassifyVariableToStatic}
        onReclassifyVariableToRemove={props.onReclassifyVariableToRemove}
        onSpotClassifyVariable={props.onSpotClassifyVariable}
        spotClassifyingBlockId={props.spotClassifyingBlockId}
      />
    );
  }

  const targetLoop = (structure.loops ?? []).find((l) => l.name === activeTab);
  if (targetLoop) {
    const tableBlockId = (targetLoop.source as { tableBlockId?: string })?.tableBlockId;
    const siblingLoops =
      tableBlockId && tableBlockId.startsWith("tbl_")
        ? (structure.loops ?? []).filter(
            (l) =>
              (l.source as { tableBlockId?: string })?.tableBlockId ===
              tableBlockId,
          )
        : [targetLoop];

    const mainTitle = targetLoop.label || toHeaderCase(targetLoop.name);

    return (
      <div className="flex-1 min-h-0 bg-background/50 flex flex-col overflow-y-auto">
        {/* Single Main Header Banner for the entire tab */}
        <div className="flex items-center justify-between border-b p-6 bg-card/10 shrink-0">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <Table className="size-5 text-primary" />
              <span>{mainTitle}</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Configure template structure, field locks, and default values for repeating rows.
            </p>
          </div>

          <StructureConfigTableOptionsMenu
            loop={targetLoop}
            tableBlockId={tableBlockId}
            spotClassifyingBlockId={props.spotClassifyingBlockId}
            onSpotClassifyLoop={props.onSpotClassifyLoop}
            onEditLoop={props.onEditLoop}
            onReclassifyLoopToField={props.onReclassifyLoopToField}
            onReclassifyLoopToStatic={props.onReclassifyLoopToStatic}
            onReclassifyLoopToRemove={props.onReclassifyLoopToRemove}
            trigger={
              <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs">
                <MoreHorizontal className="size-4" />
                <span>Table Options</span>
              </Button>
            }
          />
        </div>

        <div className="flex-1 min-h-0 divide-y">
          {siblingLoops.map((loop) => (
            <LoopWorkspaceEditor
              key={loop.name}
              loop={loop}
              hideHeader={true}
              showSubSectionTitle={siblingLoops.length > 1}
              lockedFields={lockedFields ?? {}}
              loopPages={props.loopPages}
              setLoopPage={props.setLoopPage}
              onToggleFieldLock={props.onToggleLoopFieldLock}
              onItemValueChange={props.onLoopItemValueChange}
              onToggleAiEnabled={props.onToggleLoopAiEnabled}
              onAiPromptHintChange={props.onLoopAiPromptHintChange}
              onAddItem={props.onAddItem}
              onRemoveItem={props.onRemoveItem}
              onEditLoop={props.onEditLoop}
              onReclassifyLoopToField={props.onReclassifyLoopToField}
              onReclassifyLoopToStatic={props.onReclassifyLoopToStatic}
              onReclassifyLoopToRemove={props.onReclassifyLoopToRemove}
              onSpotClassifyLoop={props.onSpotClassifyLoop}
              spotClassifyingBlockId={props.spotClassifyingBlockId}
            />
          ))}
        </div>
      </div>
    );
  }

  // Safe fallback if activeTab does not match any current loop
  if ((structure.variables ?? []).length > 0) {
    return (
      <GlobalVariablesTab
        variables={structure.variables ?? []}
        lockedFields={lockedFields ?? {}}
        previousLockedFields={previousLockedFields}
        onValueChange={props.onVariableValueChange}
        onToggleLock={props.onToggleVariableLock}
        onReclassifyVariableToLoop={props.onReclassifyVariableToLoop}
        onReclassifyVariableToStatic={props.onReclassifyVariableToStatic}
        onReclassifyVariableToRemove={props.onReclassifyVariableToRemove}
        onSpotClassifyVariable={props.onSpotClassifyVariable}
        spotClassifyingBlockId={props.spotClassifyingBlockId}
      />
    );
  }

  if ((structure.loops ?? []).length > 0) {
    const fallbackLoop = structure.loops[0];
    return (
      <div className="flex-1 min-h-0 bg-background/50 flex flex-col overflow-y-auto">
        <div className="flex flex-col gap-1 border-b p-6 bg-card/10 shrink-0">
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            {fallbackLoop.label || toHeaderCase(fallbackLoop.name)}
          </h2>
          <p className="text-sm text-muted-foreground">
            Configure template structure, field locks, and default values for repeating rows.
          </p>
        </div>
        <div className="flex-1 min-h-0">
          <LoopWorkspaceEditor
            loop={fallbackLoop}
            hideHeader={true}
            lockedFields={lockedFields ?? {}}
            loopPages={props.loopPages}
            setLoopPage={props.setLoopPage}
            onToggleFieldLock={props.onToggleLoopFieldLock}
            onItemValueChange={props.onLoopItemValueChange}
            onAddItem={props.onAddItem}
            onRemoveItem={props.onRemoveItem}
            onEditLoop={props.onEditLoop}
            onReclassifyLoopToField={props.onReclassifyLoopToField}
            onReclassifyLoopToStatic={props.onReclassifyLoopToStatic}
            onReclassifyLoopToRemove={props.onReclassifyLoopToRemove}
            onSpotClassifyLoop={props.onSpotClassifyLoop}
            spotClassifyingBlockId={props.spotClassifyingBlockId}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center border border-dashed rounded-xl p-8 bg-muted/10 text-center m-6">
      <Braces className="size-8 text-muted-foreground mb-3" />
      <p className="text-sm font-medium text-foreground">No template structure available</p>
    </div>
  );
}
