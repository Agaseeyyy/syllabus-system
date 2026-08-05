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

/** Immutably updates the loop item at `itemPath` (recurses into children). */
export function updateLoopItemsAtPath(
  items: LockedLoopItem[],
  itemPath: number[],
  updater: (item: LockedLoopItem) => LockedLoopItem,
): LockedLoopItem[] {
  const [currentIndex, ...rest] = itemPath;

  return items.map((item, index) => {
    if (index !== currentIndex) return item;
    if (rest.length === 0) return updater(item);

    const children = Array.isArray(item.children) ? item.children : [];
    return {
      ...item,
      children: updateLoopItemsAtPath(children, rest, updater),
    };
  });
}

/** Immutably appends a child loop item at `itemPath`. */
export function appendLoopChildAtPath(
  items: LockedLoopItem[],
  itemPath: number[],
  child: LockedLoopItem,
): LockedLoopItem[] {
  const [currentIndex, ...rest] = itemPath;

  return items.map((item, index) => {
    if (index !== currentIndex) return item;

    if (rest.length === 0) {
      const children = Array.isArray(item.children) ? item.children : [];
      return {
        ...item,
        children: [...children, child],
      };
    }

    const children = Array.isArray(item.children) ? item.children : [];
    return {
      ...item,
      children: appendLoopChildAtPath(children, rest, child),
    };
  });
}

/** Immutably removes the loop item at `itemPath`; prunes empty children keys. */
export function removeLoopItemAtPath(
  items: LockedLoopItem[],
  itemPath: number[],
): LockedLoopItem[] {
  const [currentIndex, ...rest] = itemPath;

  if (rest.length === 0) {
    return items.filter((_, index) => index !== currentIndex);
  }

  return items.map((item, index) => {
    if (index !== currentIndex) return item;

    const children = Array.isArray(item.children) ? item.children : [];
    const nextChildren = removeLoopItemAtPath(children, rest);

    if (nextChildren.length === 0) {
      const nextItem = { ...item };
      delete nextItem.children;
      return nextItem;
    }

    return {
      ...item,
      children: nextChildren,
    };
  });
}
