"use client";

import { useState, useEffect, useRef } from "react";

import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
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
import {
  removeVariable as removeVariableMutation,
  removeLoop as removeLoopMutation,
  reclassifyVariableToLoop as reclassifyVariableToLoopMutation,
  reclassifyLoopToVariable as reclassifyLoopToVariableMutation,
  reclassifyVariableToStatic as reclassifyVariableToStaticMutation,
  reclassifyLoopToStatic as reclassifyLoopToStaticMutation,
} from "@/modules/templates/utils/structure-config-mutations";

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
    const next = removeVariableMutation(structure, lockedFields, variableName);
    setStructure(next.structure);
    setLockedFields(next.lockedFields);
  }

  function removeLoop(loopName: string) {
    const next = removeLoopMutation(structure, lockedFields, loopName);
    setStructure(next.structure);
    setLockedFields(next.lockedFields);
  }

  function reclassifyVariableToLoop(variableName: string) {
    const next = reclassifyVariableToLoopMutation(structure, lockedFields, variableName);
    setStructure(next.structure);
    setLockedFields(next.lockedFields);
  }

  function reclassifyLoopToVariable(loopName: string) {
    const next = reclassifyLoopToVariableMutation(structure, lockedFields, loopName);
    setStructure(next.structure);
    setLockedFields(next.lockedFields);
  }

  function reclassifyVariableToStatic(variableName: string) {
    const next = reclassifyVariableToStaticMutation(structure, lockedFields, variableName);
    setStructure(next.structure);
    setLockedFields(next.lockedFields);
  }

  function reclassifyLoopToStatic(loopName: string) {
    const next = reclassifyLoopToStaticMutation(structure, lockedFields, loopName);
    setStructure(next.structure);
    setLockedFields(next.lockedFields);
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
