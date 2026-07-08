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
          <LoopSection
            key={loop.name}
            loop={loop}
            lockedFields={lockedFields}
            onToggleLocked={onToggleLocked}
            onItemValueChange={onItemValueChange}
            onAddItem={onAddItem}
            onRemoveItem={onRemoveItem}
            onAddChildItem={onAddChildItem}
            onToggleRichText={onToggleRichText}
          />
        ))}
      </Accordion>
    </div>
  );
}
