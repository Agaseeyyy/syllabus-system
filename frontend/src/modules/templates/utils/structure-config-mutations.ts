import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import {
  createEmptyLoopItem,
  getLockedLoopItems,
  isMatrixLoop,
  seedMatrixLoopItems,
} from "@/modules/templates/utils/structure-config-helpers";

export interface StructureMutationResult {
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
}

// Both variable-removing mutations drop the variable entry and unlock it;
// only the removeBlocks edit differs (union-add vs. filter-out).
function removeVariableEntry(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  variableName: string,
  editRemoveBlocks: (
    removeBlocks: string[],
    variable: TemplateStructure["variables"][number] | undefined,
  ) => string[],
): StructureMutationResult {
  const variable = structure.variables.find((item) => item.name === variableName);

  const nextLocked = { ...lockedFields };
  delete nextLocked[variableName];

  return {
    structure: {
      ...structure,
      variables: structure.variables.filter((item) => item.name !== variableName),
      removeBlocks: editRemoveBlocks(structure.removeBlocks ?? [], variable),
    },
    lockedFields: nextLocked,
  };
}

export function removeVariable(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  variableName: string,
): StructureMutationResult {
  return removeVariableEntry(structure, lockedFields, variableName, (removeBlocks, variable) => {
    const targetBlockId = (variable?.source as { blockId?: string })?.blockId;
    const regionTables = (variable?.source as { regionTables?: string[] })?.regionTables ?? [];
    const blocksToAdd: string[] = [];
    if (targetBlockId) blocksToAdd.push(targetBlockId);
    if (regionTables.length > 0) blocksToAdd.push(...regionTables);
    return [...new Set([...removeBlocks, ...blocksToAdd])];
  });
}

// Both loop-removing mutations drop the loop entry, unlock it and rewrite
// removeBlocks; only the block edit differs (append vs. filter out).
function removeLoopEntry(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  loopName: string,
  editRemoveBlocks: (removeBlocks: string[], tableBlockId?: string) => string[] | undefined,
): StructureMutationResult {
  const loop = structure.loops.find((item) => item.name === loopName);
  const tableBlockId = (loop?.source as { tableBlockId?: string })?.tableBlockId;

  const nextLocked = { ...lockedFields };
  delete nextLocked[loopName];

  const nextRemoveBlocks = editRemoveBlocks(structure.removeBlocks ?? [], tableBlockId);

  return {
    structure: {
      ...structure,
      loops: structure.loops.filter((item) => item.name !== loopName),
      ...(nextRemoveBlocks ? { removeBlocks: nextRemoveBlocks } : {}),
    },
    lockedFields: nextLocked,
  };
}

export function removeLoop(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  loopName: string,
): StructureMutationResult {
  return removeLoopEntry(structure, lockedFields, loopName, (removeBlocks, tableBlockId) =>
    tableBlockId ? [...new Set([...removeBlocks, tableBlockId])] : undefined,
  );
}

export function reclassifyVariableToLoop(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  variableName: string,
): StructureMutationResult {
  const v = structure.variables.find((item) => item.name === variableName);
  if (!v) return { structure, lockedFields };

  const targetTableId =
    (v.source as { regionTables?: string[] } | undefined)?.regionTables?.[0] ||
    ((v.source as { blockId?: string } | undefined)?.blockId?.startsWith("tbl_")
      ? (v.source as { blockId?: string } | undefined)?.blockId
      : undefined);

  const newLoop: TemplateStructure["loops"][number] = {
    name: v.name,
    label: v.label || v.name,
    fields: [
      {
        name: "item",
        label: "Item / Content",
        locked: false,
        richText: true,
      },
    ],
    source: {
      tableBlockId: targetTableId || (v.source as { blockId?: string })?.blockId,
      sectionTitle: (v.source as { sectionTitle?: string })?.sectionTitle || v.label,
    },
    aiConfig: v.aiConfig ?? { enabled: true },
  };

  const nextLocked = { ...lockedFields };
  delete nextLocked[variableName];

  return {
    structure: {
      ...structure,
      variables: structure.variables.filter((item) => item.name !== variableName),
      loops: [...structure.loops.filter((l) => l.name !== variableName), newLoop],
    },
    lockedFields: nextLocked,
  };
}

export function reclassifyLoopToVariable(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  loopName: string,
): StructureMutationResult {
  const loop = structure.loops.find((item) => item.name === loopName);
  if (!loop) return { structure, lockedFields };

  const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;

  const newVar: TemplateStructure["variables"][number] = {
    name: loop.name,
    label: loop.label || loop.name,
    locked: false,
    binding: "user_input",
    richText: true,
    aiConfig: loop.aiConfig ?? { enabled: true, promptHint: "Draft content for this section." },
    source: {
      blockId: tableBlockId,
      sectionTitle: (loop.source as { sectionTitle?: string })?.sectionTitle || loop.label,
    },
  };

  const nextLocked = { ...lockedFields };
  delete nextLocked[loopName];

  return {
    structure: {
      ...structure,
      loops: structure.loops.filter((l) => l.name !== loopName),
      variables: [...structure.variables.filter((v) => v.name !== loopName), newVar],
    },
    lockedFields: nextLocked,
  };
}

export function reclassifyVariableToStatic(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  variableName: string,
): StructureMutationResult {
  return removeVariableEntry(structure, lockedFields, variableName, (removeBlocks, variable) => {
    const targetBlockId = (variable?.source as { blockId?: string })?.blockId;
    return removeBlocks.filter((b) => b !== targetBlockId);
  });
}

export function reclassifyLoopToStatic(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  loopName: string,
): StructureMutationResult {
  return removeLoopEntry(structure, lockedFields, loopName, (removeBlocks, tableBlockId) =>
    removeBlocks.filter((block) => block !== tableBlockId),
  );
}

export function toggleLoopFieldLock(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  defaultFields: LockedFieldsState,
  loopName: string,
  fieldName: string,
  locked: boolean,
): StructureMutationResult {
  const loop = structure.loops.find((item) => item.name === loopName);
  if (!loop) return { structure, lockedFields };

  const nextStructure: TemplateStructure = {
    ...structure,
    loops: structure.loops.map((loop) =>
      loop.name === loopName
        ? {
            ...loop,
            fields: loop.fields.map((field) =>
              field.name === fieldName ? {
                ...field,
                valueSource: locked ? "template" : "user",
                locked,
                richText: true,
                ...(field.semantic ? { semantic: { ...field.semantic, confirmed: true } } : {}),
              } : field,
            ),
          }
        : loop,
    ),
  };

  const next: LockedFieldsState = { ...lockedFields };
  const items = getLockedLoopItems(next, loopName);
  const defaultItems = getLockedLoopItems(defaultFields, loopName);

  if (!locked) {
    const remainingLockedFields = loop.fields.filter(
      (field) => field.name !== fieldName && field.locked,
    );

    if (remainingLockedFields.length === 0) {
      delete next[loopName];
      return { structure: nextStructure, lockedFields: next };
    }

    next[loopName] = items.map((item) => {
      const nextItem = { ...item };
      delete nextItem[fieldName];
      return nextItem;
    });
    return { structure: nextStructure, lockedFields: next };
  }

  next[loopName] =
    items.length > 0
      ? items.map((item, index) => ({
          ...item,
          [fieldName]:
            item[fieldName] ?? defaultItems[index]?.[fieldName] ?? "",
        }))
      : defaultItems.length > 0
        ? defaultItems.map((item) => ({
            [fieldName]: item[fieldName] ?? "",
          }))
        : [
            createEmptyLoopItem(
              loop.fields.map((field) =>
                field.name === fieldName ? { ...field, locked: true, richText: true } : field,
              )
            ),
          ];
  // Matrix loops (CAM): expose the full PO/PI + CO/CI skeleton when locked
  if (isMatrixLoop(loop)) {
    next[loopName] = seedMatrixLoopItems(loop, next[loopName]);
  }

  return { structure: nextStructure, lockedFields: next };
}

export function setAllLoopFieldLocks(
  structure: TemplateStructure,
  lockedFields: LockedFieldsState,
  defaultFields: LockedFieldsState,
  loopName: string,
  locked: boolean,
): StructureMutationResult {
  const loop = structure.loops.find((item) => item.name === loopName);
  if (!loop) return { structure, lockedFields };

  // Fold each field against the accumulated result so every field composes in
  // one pass (a synchronous per-field loop over toggleLoopFieldLock would
  // otherwise read stale base state and leave only the last field changed).
  let acc: StructureMutationResult = { structure, lockedFields };
  for (const field of loop.fields ?? []) {
    if (field.name.startsWith("show_") || field.locked === locked) continue;
    acc = toggleLoopFieldLock(
      acc.structure,
      acc.lockedFields,
      defaultFields,
      loopName,
      field.name,
      locked,
    );
  }
  return acc;
}

export function setVariableAiEnabled(
  structure: TemplateStructure,
  variableName: string,
  enabled: boolean,
): TemplateStructure {
  return {
    ...structure,
    variables: structure.variables.map((variable) =>
      variable.name === variableName
        ? { ...variable, aiConfig: { ...(variable.aiConfig ?? { enabled: true }), enabled } }
        : variable,
    ),
  };
}

export function setVariableAiPromptHint(
  structure: TemplateStructure,
  variableName: string,
  promptHint: string,
): TemplateStructure {
  return {
    ...structure,
    variables: structure.variables.map((variable) =>
      variable.name === variableName
        ? {
            ...variable,
            aiConfig: {
              enabled: variable.aiConfig?.enabled ?? !variable.locked,
              ...variable.aiConfig,
              promptHint: promptHint || undefined,
            },
          }
        : variable,
    ),
  };
}

export function setVariableAiDependsOn(
  structure: TemplateStructure,
  variableName: string,
  dependsOn: string[],
): TemplateStructure {
  return {
    ...structure,
    variables: structure.variables.map((variable) =>
      variable.name === variableName
        ? {
            ...variable,
            aiConfig: {
              enabled: variable.aiConfig?.enabled ?? !variable.locked,
              ...variable.aiConfig,
              dependsOn: dependsOn.length ? dependsOn : undefined,
            },
          }
        : variable,
    ),
  };
}

export function setLoopAiEnabled(
  structure: TemplateStructure,
  loopName: string,
  enabled: boolean,
): TemplateStructure {
  return {
    ...structure,
    loops: structure.loops.map((loop) =>
      loop.name === loopName
        ? { ...loop, aiConfig: { ...(loop.aiConfig ?? { enabled: true }), enabled } }
        : loop,
    ),
  };
}

export function setLoopAiPromptHint(
  structure: TemplateStructure,
  loopName: string,
  promptHint: string,
): TemplateStructure {
  return {
    ...structure,
    loops: structure.loops.map((loop) =>
      loop.name === loopName
        ? {
            ...loop,
            aiConfig: {
              enabled: loop.aiConfig?.enabled ?? true,
              ...loop.aiConfig,
              promptHint: promptHint || undefined,
            },
          }
        : loop,
    ),
  };
}

export function setLoopAiDependsOn(
  structure: TemplateStructure,
  loopName: string,
  dependsOn: string[],
): TemplateStructure {
  return {
    ...structure,
    loops: structure.loops.map((loop) =>
      loop.name === loopName
        ? {
            ...loop,
            aiConfig: {
              enabled: loop.aiConfig?.enabled ?? true,
              ...loop.aiConfig,
              dependsOn: dependsOn.length ? dependsOn : undefined,
            },
          }
        : loop,
    ),
  };
}
