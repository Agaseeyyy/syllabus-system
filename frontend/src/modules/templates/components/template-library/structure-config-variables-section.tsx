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
  onToggleAiEnabled?: (variableName: string, enabled: boolean) => void;
  onAiPromptHintChange?: (variableName: string, promptHint: string) => void;
};

export function StructureConfigVariablesSection({
  variables,
  lockedFields,
  onToggleLock,
  onValueChange,
  onToggleRichText,
  onToggleAiEnabled,
  onAiPromptHintChange,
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
                <div key={variable.name} className="flex flex-col">
                  <FieldRow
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
                  {onToggleAiEnabled ? (
                    <div className="flex flex-col gap-2 border-t bg-muted/5 p-3">
                      <label className="flex items-center justify-between text-xs">
                        <span className="font-medium">AI Generate</span>
                        <input
                          type="checkbox"
                          checked={variable.aiConfig?.enabled !== false && !variable.locked}
                          disabled={variable.locked}
                          onChange={(e) => onToggleAiEnabled(variable.name, e.target.checked)}
                          className="h-4 w-4"
                        />
                      </label>
                      {variable.aiConfig?.enabled !== false && !variable.locked ? (
                        <input
                          type="text"
                          placeholder="Prompt hint (optional)"
                          value={variable.aiConfig?.promptHint ?? ""}
                          onChange={(e) => onAiPromptHintChange?.(variable.name, e.target.value)}
                          className="w-full rounded border bg-background px-2 py-1 text-xs"
                        />
                      ) : null}
                      {variable.locked ? (
                        <span className="text-[10px] text-muted-foreground">Locked fields are fixed and not AI-generated.</span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
