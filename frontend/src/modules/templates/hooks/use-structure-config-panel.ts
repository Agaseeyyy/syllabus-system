"use client";

import { useState, useEffect, useRef } from "react";

import type {
  LockedFieldsState,
  LockedLoopItem,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import {
  appendLoopChildAtPath,
  createEmptyLoopItem,
  getLockedLoopItems,
  isMatrixLoop,
  removeLoopItemAtPath,
  seedMatrixLoopItems,
  updateLoopItemsAtPath,
} from "@/modules/templates/utils/structure-config-helpers";

export type StructureConfigPanelHandlers = {
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  loopPages: Record<string, number>;
  setLoopPage: (loopName: string, page: number) => void;
  toggleVariableLock: (variableName: string, locked: boolean) => void;
  handleFieldValueChange: (variableName: string, value: string) => void;
  toggleLoopFieldLock: (
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) => void;
  handleLoopItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  addLoopItem: (loopName: string) => void;
  addLoopChild: (loopName: string, itemPath: number[]) => void;
  removeLoopItem: (loopName: string, itemPath: number[]) => void;
  toggleVariableAiEnabled: (variableName: string, enabled: boolean) => void;
  updateVariableAiPromptHint: (variableName: string, promptHint: string) => void;
  updateVariableAiDependsOn: (variableName: string, dependsOn: string[]) => void;
  toggleLoopAiEnabled: (loopName: string, enabled: boolean) => void;
  updateLoopAiPromptHint: (loopName: string, promptHint: string) => void;
  updateLoopAiDependsOn: (loopName: string, dependsOn: string[]) => void;
  removeVariable: (variableName: string) => void;
  removeLoop: (loopName: string) => void;
  reclassifyVariableToLoop: (variableName: string) => void;
  reclassifyLoopToVariable: (loopName: string) => void;
  reclassifyVariableToStatic: (variableName: string) => void;
  reclassifyLoopToStatic: (loopName: string) => void;
};

export function useStructureConfigPanel({
  initialStructure,
  initialLockedFields,
  initialDefaultFields,
}: {
  initialStructure: TemplateStructure | undefined;
  initialLockedFields: LockedFieldsState | undefined;
  initialDefaultFields: LockedFieldsState | undefined;
}): StructureConfigPanelHandlers {
  const [structure, setStructure] = useState<TemplateStructure>(
    initialStructure ?? { variables: [], loops: [] },
  );
  const [lockedFields, setLockedFields] = useState<LockedFieldsState>(() => {
    const initial = (initialLockedFields as LockedFieldsState | undefined) ?? {};
    // Matrix loops (CAM): seed the full PO/PI + CO/CI skeleton so the Course
    // Outcome/Indicator half is exposed as editable, lockable row entries.
    const next: LockedFieldsState = { ...initial };
    for (const loop of initialStructure?.loops ?? []) {
      const hasLockedField = (loop.fields ?? []).some((f) => f.locked);
      if (!hasLockedField || !isMatrixLoop(loop)) continue;
      next[loop.name] = seedMatrixLoopItems(loop, getLockedLoopItems(next, loop.name));
    }
    return next;
  });
  const [defaultFields, setDefaultFields] = useState<LockedFieldsState>(
    initialDefaultFields ?? {},
  );

  const prevStructureJsonRef = useRef<string>(JSON.stringify(initialStructure));
  useEffect(() => {
    const nextJson = JSON.stringify(initialStructure);
    if (initialStructure && prevStructureJsonRef.current !== nextJson) {
      prevStructureJsonRef.current = nextJson;
      setStructure(initialStructure);
    }
  }, [initialStructure]);

  const prevLockedJsonRef = useRef<string>(JSON.stringify(initialLockedFields));
  useEffect(() => {
    const nextJson = JSON.stringify(initialLockedFields);
    if (initialLockedFields && prevLockedJsonRef.current !== nextJson) {
      prevLockedJsonRef.current = nextJson;
      setLockedFields(initialLockedFields);
    }
  }, [initialLockedFields]);

  const prevDefaultJsonRef = useRef<string>(JSON.stringify(initialDefaultFields));
  useEffect(() => {
    const nextJson = JSON.stringify(initialDefaultFields);
    if (initialDefaultFields && prevDefaultJsonRef.current !== nextJson) {
      prevDefaultJsonRef.current = nextJson;
      setDefaultFields(initialDefaultFields);
    }
  }, [initialDefaultFields]);

  const defaultTab =
    (initialStructure?.variables?.length ?? 0) > 0
      ? "variables"
      : (initialStructure?.loops?.[0]?.name ?? "variables");

  const [activeTab, setActiveTab] = useState<string>(defaultTab);
  const [loopPages, setLoopPages] = useState<Record<string, number>>({});

  useEffect(() => {
    if (activeTab !== "variables" && !structure.loops.some((l) => l.name === activeTab)) {
      setActiveTab("variables");
    }
  }, [structure.loops, activeTab]);

  function setLoopPage(loopName: string, page: number) {
    setLoopPages((current) => ({ ...current, [loopName]: page }));
  }

  function findLoop(loopName: string) {
    return structure.loops.find((loop) => loop.name === loopName);
  }

  function getLockedLoopFields(loopName: string) {
    return findLoop(loopName)?.fields.filter((field) => field.locked) ?? [];
  }

  function toggleVariableLock(variableName: string, locked: boolean) {
    setStructure((current) => ({
      ...current,
      variables: current.variables.map((variable) =>
        variable.name === variableName ? { ...variable, locked, richText: true } : variable,
      ),
    }));

    if (!locked) {
      setLockedFields((current) => {
        const next = { ...current };
        delete next[variableName];
        return next;
      });
      return;
    }

    setLockedFields((current) => {
      if (current[variableName] !== undefined) return current;
      const value = defaultFields[variableName];
      return {
        ...current,
        [variableName]: typeof value === "string" ? value : "",
      };
    });
  }

  function handleFieldValueChange(variableName: string, value: string) {
    setLockedFields((current) => ({ ...current, [variableName]: value }));
  }

  function toggleLoopFieldLock(
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) {
    const loop = findLoop(loopName);
    if (!loop) {
      return;
    }

    setStructure((current) => ({
      ...current,
      loops: current.loops.map((loop) =>
        loop.name === loopName
          ? {
              ...loop,
              fields: loop.fields.map((field) =>
                field.name === fieldName ? { ...field, locked, richText: true } : field,
              ),
            }
          : loop,
      ),
    }));

    setLockedFields((current) => {
      const next = { ...current };
      const items = getLockedLoopItems(next, loopName);
      const defaultItems = getLockedLoopItems(defaultFields, loopName);

      if (!locked) {
        const remainingLockedFields = loop.fields.filter(
          (field) => field.name !== fieldName && field.locked,
        );

        if (remainingLockedFields.length === 0) {
          delete next[loopName];
          return next;
        }

        next[loopName] = items.map((item) => {
          const nextItem = { ...item };
          delete nextItem[fieldName];
          return nextItem;
        });
        return next;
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

      return next;
    });
  }

  function handleLoopItemValueChange(
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) {
    setLockedFields((current) => ({
      ...current,
      [loopName]: updateLoopItemsAtPath(
        getLockedLoopItems(current, loopName),
        itemPath,
        (item) => ({ ...item, [fieldName]: value }),
      ),
    }));
  }

  function addLoopItem(loopName: string) {
    const loop = findLoop(loopName);
    if (!loop) {
      return;
    }

    const lockedLoopFields = getLockedLoopFields(loopName);
    if (lockedLoopFields.length === 0) {
      return;
    }

    setLockedFields((current) => ({
      ...current,
      [loopName]: [
        ...getLockedLoopItems(current, loopName),
        createEmptyLoopItem(loop.fields.map(f => ({ ...f, richText: true }))),
      ],
    }));
  }

  function addLoopChild(loopName: string, itemPath: number[]) {
    const loop = findLoop(loopName);
    if (!loop) {
      return;
    }

    setLockedFields((current) => {
      const items = getLockedLoopItems(current, loopName);
      const next = { ...current };
      next[loopName] = appendLoopChildAtPath(
        items,
        itemPath,
        createEmptyLoopItem(loop.fields.map(f => ({ ...f, richText: true }))),
      );
      return next;
    });
  }

  function removeLoopItem(loopName: string, itemPath: number[]) {
    setLockedFields((current) => {
      const items = getLockedLoopItems(current, loopName);
      const nextItems = removeLoopItemAtPath(items, itemPath);

      const next = { ...current };

      if (nextItems.length === 0) {
        delete next[loopName];
        return next;
      }

      next[loopName] = nextItems;
      return next;
    });
  }

  function toggleVariableAiEnabled(variableName: string, enabled: boolean) {
    setStructure((current) => ({
      ...current,
      variables: current.variables.map((variable) =>
        variable.name === variableName
          ? { ...variable, aiConfig: { ...(variable.aiConfig ?? { enabled: true }), enabled } }
          : variable,
      ),
    }));
  }

  function updateVariableAiPromptHint(variableName: string, promptHint: string) {
    setStructure((current) => ({
      ...current,
      variables: current.variables.map((variable) =>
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
    }));
  }

  function updateVariableAiDependsOn(variableName: string, dependsOn: string[]) {
    setStructure((current) => ({
      ...current,
      variables: current.variables.map((variable) =>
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
    }));
  }

  function toggleLoopAiEnabled(loopName: string, enabled: boolean) {
    setStructure((current) => ({
      ...current,
      loops: current.loops.map((loop) =>
        loop.name === loopName ? { ...loop, aiConfig: { ...(loop.aiConfig ?? { enabled: true }), enabled } } : loop,
      ),
    }));
  }

  function updateLoopAiPromptHint(loopName: string, promptHint: string) {
    setStructure((current) => ({
      ...current,
      loops: current.loops.map((loop) =>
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
    }));
  }

  function updateLoopAiDependsOn(loopName: string, dependsOn: string[]) {
    setStructure((current) => ({
      ...current,
      loops: current.loops.map((loop) =>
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
    }));
  }

  function removeVariable(variableName: string) {
    const v = structure.variables.find((item) => item.name === variableName);
    const targetBlockId = (v?.source as { blockId?: string })?.blockId;
    const regionTables = (v?.source as { regionTables?: string[] })?.regionTables ?? [];
    const blocksToAdd: string[] = [];
    if (targetBlockId) blocksToAdd.push(targetBlockId);
    if (regionTables.length > 0) blocksToAdd.push(...regionTables);

    setStructure((current) => ({
      ...current,
      variables: current.variables.filter((item) => item.name !== variableName),
      removeBlocks: [...new Set([...(current.removeBlocks ?? []), ...blocksToAdd])],
    }));

    setLockedFields((current) => {
      const next = { ...current };
      delete next[variableName];
      return next;
    });
  }

  function removeLoop(loopName: string) {
    const loop = structure.loops.find((item) => item.name === loopName);
    const tableBlockId = (loop?.source as { tableBlockId?: string })?.tableBlockId;

    setStructure((current) => ({
      ...current,
      loops: current.loops.filter((item) => item.name !== loopName),
      removeBlocks: tableBlockId
        ? [...new Set([...(current.removeBlocks ?? []), tableBlockId])]
        : current.removeBlocks,
    }));

    setLockedFields((current) => {
      const next = { ...current };
      delete next[loopName];
      return next;
    });
  }

  function reclassifyVariableToLoop(variableName: string) {
    const v = structure.variables.find((item) => item.name === variableName);
    if (!v) return;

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

    setStructure((current) => ({
      ...current,
      variables: current.variables.filter((item) => item.name !== variableName),
      loops: [...current.loops.filter((l) => l.name !== variableName), newLoop],
    }));

    setLockedFields((current) => {
      const next = { ...current };
      delete next[variableName];
      return next;
    });
  }

  function reclassifyLoopToVariable(loopName: string) {
    const loop = structure.loops.find((item) => item.name === loopName);
    if (!loop) return;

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

    setStructure((current) => ({
      ...current,
      loops: current.loops.filter((l) => l.name !== loopName),
      variables: [...current.variables.filter((v) => v.name !== loopName), newVar],
    }));

    setLockedFields((current) => {
      const next = { ...current };
      delete next[loopName];
      return next;
    });
  }

  function reclassifyVariableToStatic(variableName: string) {
    const v = structure.variables.find((item) => item.name === variableName);
    const targetBlockId = (v?.source as { blockId?: string })?.blockId;

    setStructure((current) => ({
      ...current,
      variables: current.variables.filter((item) => item.name !== variableName),
      removeBlocks: (current.removeBlocks ?? []).filter((b) => b !== targetBlockId),
    }));

    setLockedFields((current) => {
      const next = { ...current };
      delete next[variableName];
      return next;
    });
  }

  function reclassifyLoopToStatic(loopName: string) {
    const loop = structure.loops.find((item) => item.name === loopName);
    const tableBlockId = (loop?.source as { tableBlockId?: string })?.tableBlockId;

    setStructure((current) => ({
      ...current,
      loops: current.loops.filter((item) => item.name !== loopName),
      removeBlocks: (current.removeBlocks ?? []).filter((b) => b !== tableBlockId),
    }));

    setLockedFields((current) => {
      const next = { ...current };
      delete next[loopName];
      return next;
    });
  }

  return {
    structure,
    lockedFields,
    defaultFields,
    activeTab,
    setActiveTab,
    loopPages,
    setLoopPage,
    toggleVariableLock,
    handleFieldValueChange,
    toggleLoopFieldLock,
    handleLoopItemValueChange,
    addLoopItem,
    addLoopChild,
    removeLoopItem,
    toggleVariableAiEnabled,
    updateVariableAiPromptHint,
    updateVariableAiDependsOn,
    toggleLoopAiEnabled,
    updateLoopAiPromptHint,
    updateLoopAiDependsOn,
    removeVariable,
    removeLoop,
    reclassifyVariableToLoop,
    reclassifyLoopToVariable,
    reclassifyVariableToStatic,
    reclassifyLoopToStatic,
  };
}
