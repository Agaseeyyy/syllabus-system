"use client";

import { Accordion } from "@/shared/components/ui/accordion";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import { LoopSection } from "./structure-config-loop-editors";
import { SectionHeading } from "./structure-config-heading";

export type StructureConfigLoopsSectionProps = {
  loops: TemplateStructure["loops"];
  lockedFields: LockedFieldsState;
  onToggleLocked: (
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) => void;
  onItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string) => void;
  onRemoveItem: (loopName: string, itemPath: number[]) => void;
  onAddChildItem: (loopName: string, itemPath: number[]) => void;
  onToggleRichText: (
    loopName: string,
    fieldName: string,
    richText: boolean,
  ) => void;
  onToggleAiEnabled?: (loopName: string, enabled: boolean) => void;
  onAiPromptHintChange?: (loopName: string, promptHint: string) => void;
};

export function StructureConfigLoopsSection({
  loops,
  lockedFields,
  onToggleLocked,
  onItemValueChange,
  onAddItem,
  onRemoveItem,
  onAddChildItem,
  onToggleRichText,
  onToggleAiEnabled,
  onAiPromptHintChange,
}: StructureConfigLoopsSectionProps) {
  return (
    <div className="flex flex-col gap-3">
      <SectionHeading title="Repeating Sections" />
      <Accordion
        type="multiple"
        defaultValue={loops.map((loop) => loop.name)}
        className="flex flex-col gap-3"
      >
        {loops.map((loop) => (
          <div key={loop.name} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
            {onToggleAiEnabled ? (
              <div className="flex flex-col gap-2 border-b pb-3">
                <label className="flex items-center justify-between text-xs">
                  <span className="font-medium">AI Generate: {loop.name}</span>
                  <input
                    type="checkbox"
                    checked={loop.aiConfig?.enabled !== false}
                    onChange={(e) => onToggleAiEnabled(loop.name, e.target.checked)}
                    className="h-4 w-4"
                  />
                </label>
                {loop.aiConfig?.enabled !== false ? (
                  <input
                    type="text"
                    placeholder="Prompt hint (optional)"
                    value={loop.aiConfig?.promptHint ?? ""}
                    onChange={(e) => onAiPromptHintChange?.(loop.name, e.target.value)}
                    className="w-full rounded border bg-background px-2 py-1 text-xs"
                  />
                ) : null}
              </div>
            ) : null}
            <LoopSection
              loop={loop}
              lockedFields={lockedFields}
              onToggleLocked={onToggleLocked}
              onItemValueChange={onItemValueChange}
              onAddItem={onAddItem}
              onRemoveItem={onRemoveItem}
              onAddChildItem={onAddChildItem}
              onToggleRichText={onToggleRichText}
            />
          </div>
        ))}
      </Accordion>
    </div>
  );
}
