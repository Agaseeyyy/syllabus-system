"use client";

import { toSafeHeaderCase } from "@/shared/lib/utils";
import type { LockedFieldsState, TemplateStructure } from "@/modules/templates/types";
import { FieldRow, SectionHeading } from "./structure-config-panel.parts";

export type StructureConfigVariablesSectionProps = {
  variables: TemplateStructure["variables"];
  lockedFields: LockedFieldsState;
  onToggleLock: (variableName: string, locked: boolean) => void;
  onValueChange: (variableName: string, value: string) => void;
  onToggleRichText: (variableName: string, richText: boolean) => void;
};

export function StructureConfigVariablesSection({
  variables,
  lockedFields,
  onToggleLock,
  onValueChange,
  onToggleRichText,
}: StructureConfigVariablesSectionProps) {
  return (
    <div className="flex flex-col gap-3">
      <SectionHeading title="Global Variables" />
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="divide-y">
          {variables.map((variable) => {
            const value = lockedFields[variable.name];
            return (
              <FieldRow
                key={variable.name}
                name={toSafeHeaderCase(variable.name)}
                locked={variable.locked}
                systemValue={typeof value === "string" ? value : ""}
                onLockChange={(locked) => onToggleLock(variable.name, locked)}
                onValueChange={(val) => onValueChange(variable.name, val)}
                richText={Boolean(variable.richText)}
                onRichTextChange={(richText) =>
                  onToggleRichText(variable.name, richText)
                }
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
