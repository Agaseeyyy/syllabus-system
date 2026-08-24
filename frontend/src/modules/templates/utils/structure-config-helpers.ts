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

/** Full PO/PI + CO/CI matrix height used by sample generation on the backend. */
export const MATRIX_ROW_COUNT = 24;

/**
 * 4-col label/data matrix signature (e.g. Constructive Alignment Matrix):
 * exactly two fields targeting cells 1 & 3, optionally with protectedCols [0, 2].
 */
export function isMatrixLoop(loop: TemplateStructure["loops"][number]): boolean {
  const flds = (loop.fields ?? []).filter((f) => Number.isInteger(f.cellIndex));
  const cols = new Set(flds.map((f) => f.cellIndex as number));
  if (!cols.has(1) || !cols.has(3)) return false;
  const protectedCols = Array.isArray(loop.protectedColIndices)
    ? loop.protectedColIndices
    : [];
  if (protectedCols.length === 2 && protectedCols.includes(0) && protectedCols.includes(2)) {
    return true;
  }
  return flds.length === 2;
}

/**
 * Pads matrix loop entries to the loop's row span (full PO/PI + CO/CI skeleton
 * for unsplit matrices, per-half span for split ones) so every group is
 * visible, editable and lockable in the Configure UI. Empty rows are harmless:
 * preview sample generation fills them per index.
 */
export function seedMatrixLoopItems(
  loop: TemplateStructure["loops"][number],
  items: LockedLoopItem[],
): LockedLoopItem[] {
  if (!isMatrixLoop(loop)) return items;
  const rowSpan = Number((loop.source as { rowSpan?: number } | undefined)?.rowSpan) || MATRIX_ROW_COUNT;
  if (items.length >= rowSpan) return items;
  const empty: LockedLoopItem = {};
  for (const f of loop.fields ?? []) empty[f.name] = "";
  const padded = items.map((item) => ({ ...item }));
  while (padded.length < rowSpan) padded.push({ ...empty });
  return padded;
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
