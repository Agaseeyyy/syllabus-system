"use client";

import { toSafeHeaderCase } from "@/shared/utils/utils";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import { FieldRow } from "./structure-config-locked-fields";
import { SectionHeading } from "./structure-config-heading";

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
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="divide-y">
          {variables
            .filter((v, i, arr) => arr.findIndex((x) => x.name === v.name) === i)
            .map((variable) => {
              const value = lockedFields[variable.name];
              return (
                <FieldRow
                  key={variable.name}
                  name={variable.label || toSafeHeaderCase(variable.name)}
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
