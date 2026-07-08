"use client";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { cn } from "@/shared/lib/utils";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type {
  TemplateConfiguration,
  TemplateStructure,
} from "@/modules/templates/types/template-structure";
import { useStructureConfigPanel } from "@/modules/templates/hooks/use-structure-config-panel";
import { StructureConfigLoopsSection } from "./structure-config-loops-section";
import { StructureConfigVariablesSection } from "./structure-config-variables-section";

type StructureConfigPanelProps = TemplateConfiguration & {
  className?: string;
  defaultFields?: LockedFieldsState;
};

export function StructureConfigPanel({
  structure: initialStructure,
  lockedFields: initialLockedFields,
  defaultFields: initialDefaultFields,
  className,
}: StructureConfigPanelProps) {
  const {
    structure,
    lockedFields,
    defaultFields,
    toggleVariableLock,
    handleFieldValueChange,
    toggleVariableRichText,
    toggleLoopFieldLock,
    toggleLoopFieldRichText,
    handleLoopItemValueChange,
    addLoopItem,
    addLoopChild,
    removeLoopItem,
  } = useStructureConfigPanel({
    initialStructure: initialStructure as TemplateStructure | undefined,
    initialLockedFields: initialLockedFields as LockedFieldsState | undefined,
    initialDefaultFields,
  });

  const hasVariables = structure.variables.length > 0;
  const hasLoops = structure.loops.length > 0;

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-6 pb-4 max-h-[70svh]",
        className,
      )}
    >
      <input type="hidden" name="structure" value={JSON.stringify(structure)} />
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

      <ScrollArea className="min-h-0 flex-1 px-3 -mx-3">
        <div className="flex flex-col gap-6">
          {hasVariables ? (
            <StructureConfigVariablesSection
              variables={structure.variables}
              lockedFields={lockedFields}
              onToggleLock={toggleVariableLock}
              onValueChange={handleFieldValueChange}
              onToggleRichText={toggleVariableRichText}
            />
          ) : null}

          {hasLoops ? (
            <StructureConfigLoopsSection
              loops={structure.loops}
              lockedFields={lockedFields}
              onToggleLocked={toggleLoopFieldLock}
              onItemValueChange={handleLoopItemValueChange}
              onAddItem={addLoopItem}
              onRemoveItem={removeLoopItem}
              onAddChildItem={addLoopChild}
              onToggleRichText={toggleLoopFieldRichText}
            />
          ) : null}

          {!hasVariables && !hasLoops ? (
            <Empty className="mx-1 rounded-xl border border-dashed bg-muted/20 py-10">
              <EmptyHeader>
                <EmptyTitle>
                  No variables or repeating sections detected.
                </EmptyTitle>
                <EmptyDescription>
                  The uploaded template does not expose configurable fields yet.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
        </div>
      </ScrollArea>
    </div>
  );
}
