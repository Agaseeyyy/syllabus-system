import type { LockedFieldsState, LockedLoopItem } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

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
