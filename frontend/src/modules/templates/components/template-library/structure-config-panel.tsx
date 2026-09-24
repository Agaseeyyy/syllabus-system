"use client";

import { useRef, useEffect } from "react";
import { cn } from "@/shared/utils/utils";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type {
  TemplateConfiguration,
  TemplateStructure,
} from "@/modules/templates/types/template-structure";
import { useStructureConfigPanel } from "@/modules/templates/hooks/use-structure-config-panel";
import { StructureConfigWorkspace } from "./structure-config-workspace";
import { StructureConfigTabs } from "./structure-config-tabs";
import { ActiveEditorProvider } from "@/shared/components/forms/active-editor-context";
import { WordRibbonToolbar } from "@/shared/components/forms/word-ribbon-toolbar";

type StructureConfigPanelState = {
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
};

type StructureConfigPanelProps = TemplateConfiguration & {
  className?: string;
  defaultFields?: LockedFieldsState;
  previousLockedFields?: LockedFieldsState;
  onStateChange?: (state: StructureConfigPanelState) => void;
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
    initialStructure: initialStructure as TemplateStructure | undefined,
    initialLockedFields: initialLockedFields as LockedFieldsState | undefined,
    initialDefaultFields,
  });

  const onStateChangeRef = useRef(onStateChange);
  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  });

  const lastEmittedRef = useRef<string>("");
  useEffect(() => {
    const payload = {
      structure,
      lockedFields,
      defaultFields,
    };
    const payloadJson = JSON.stringify(payload);
    if (lastEmittedRef.current !== payloadJson) {
      lastEmittedRef.current = payloadJson;
      onStateChangeRef.current?.(payload);
    }
  }, [structure, lockedFields, defaultFields]);

  return (
    <ActiveEditorProvider>
      <div
        className={cn(
          "flex flex-col flex-1 border rounded-xl bg-card/30 overflow-hidden divide-y min-h-0",
          className,
        )}
      >
        <input
          type="hidden"
          name="structure"
          value={JSON.stringify(structure)}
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

        <StructureConfigTabs
          structure={structure}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
        />

        {/* Global Word-Style Formatting Ribbon */}
        <WordRibbonToolbar />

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
    </ActiveEditorProvider>
  );
}
