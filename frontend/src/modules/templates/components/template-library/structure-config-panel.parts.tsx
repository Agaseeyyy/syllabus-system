"use client";

import { type TemplateStructure, type LockedFieldsState, type LockedLoopItem } from "@/modules/templates/types";

// Re-exports from extracted subcomponent files
export { FieldRow } from "./structure-config-locked-fields";
export { LoopItemEditor, LoopSection } from "./structure-config-loop-editors";

export type { LockedFieldsState, LockedLoopItem };

export function createEmptyLoopItem(
  fields: TemplateStructure["loops"][number]["fields"],
) {
  return fields.reduce<LockedLoopItem>((item, field) => {
    if (field.locked) {
      item[field.name] = "";
    }

    return item;
  }, {});
}

export function getLockedLoopItems(
  lockedFields: LockedFieldsState,
  loopName: string,
): LockedLoopItem[] {
  const value = lockedFields[loopName];
  return Array.isArray(value) ? value : [];
}

export function SectionHeading({ title }: { title: string }) {
  return (
    <h4 className="px-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
      {title}
    </h4>
  );
}
