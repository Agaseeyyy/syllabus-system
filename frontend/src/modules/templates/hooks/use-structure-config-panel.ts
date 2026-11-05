"use client";

import { getTemplateColumnDefaults, type GradingRowBinding, type GradingColumnRole } from "@syllabus-system/shared";
import { type RequirementRowBinding, type RequirementColumnRole } from "@syllabus-system/shared";
import type { TemplateSemanticRole, TemplateAlignment } from "@syllabus-system/shared";

import { useState } from "react";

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
  toggleLoopFieldLock as toggleLoopFieldLockMutation,
  setAllLoopFieldLocks as setAllLoopFieldLocksMutation,
  setVariableAiEnabled,
  setVariableAiPromptHint,
  setVariableAiDependsOn,
  setLoopAiEnabled,
  setLoopAiPromptHint,
  setLoopAiDependsOn,
} from "@/modules/templates/utils/structure-config-mutations";

export type StructureConfigPanelHandlers = {
  setFieldAlignment: (fieldName: string, alignment: TemplateAlignment | undefined, loopName?: string) => void;
  setSemanticRole: (id: string, role: TemplateSemanticRole) => void;
  setReferencePurpose: (variableName: string, purpose: "bibliography" | "additional") => void;
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  loopPages: Record<string, number>;
  setLoopPage: (loopName: string, page: number) => void;
  toggleVariableLock: (variableName: string, locked: boolean) => void;
  setVariableChoiceCatalog: (variableName: string, catalogKey: string | null) => void;
  setGradingColumnRole: (loopName: string, fieldName: string, role: GradingColumnRole) => void;
  setGradingRowBinding: (loopName: string, index: number, binding: GradingRowBinding) => void;
  setRequirementColumnRole: (loopName: string, fieldName: string, role: RequirementColumnRole) => void;
  setRequirementRowBinding: (loopName: string, index: number, binding: RequirementRowBinding) => void;
  setLoopFieldChoiceCatalog: (loopName: string, fieldName: string, catalogKey: string | null) => void;
  handleFieldValueChange: (variableName: string, value: string) => void;
  toggleLoopFieldLock: (
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) => void;
  setAllLoopFieldsLock: (loopName: string, locked: boolean) => void;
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

  // Adjust state when props change (render-phase pattern): reset local copies
  // only when the incoming JSON content actually differs, preserving the
  // previous effect's semantics of ignoring no-op identity changes.
  const structureJson = JSON.stringify(initialStructure);
  const [prevStructureJson, setPrevStructureJson] = useState(() => JSON.stringify(initialStructure));
  if (initialStructure && prevStructureJson !== structureJson) {
    setPrevStructureJson(structureJson);
    setStructure(initialStructure);
  }

  const lockedJson = JSON.stringify(initialLockedFields);
  const [prevLockedJson, setPrevLockedJson] = useState(() => JSON.stringify(initialLockedFields));
  if (initialLockedFields && prevLockedJson !== lockedJson) {
    setPrevLockedJson(lockedJson);
    setLockedFields(initialLockedFields);
  }

  const defaultJson = JSON.stringify(initialDefaultFields);
  const [prevDefaultJson, setPrevDefaultJson] = useState(() => JSON.stringify(initialDefaultFields));
  if (initialDefaultFields && prevDefaultJson !== defaultJson) {
    setPrevDefaultJson(defaultJson);
    setDefaultFields(initialDefaultFields);
  }

  const defaultTab =
    (initialStructure?.variables?.length ?? 0) > 0
      ? "variables"
      : (initialStructure?.loops?.[0]?.name ?? "variables");

  const [activeTab, setActiveTab] = useState<string>(defaultTab);
  const [loopPages, setLoopPages] = useState<Record<string, number>>({});

  // Derive the fallback instead of an effect: a stale loop tab reads as
  // "variables" while its loop is absent, without a state update.
  const effectiveActiveTab =
    activeTab !== "variables" && !structure.loops.some((l) => l.name === activeTab)
      ? "variables"
      : activeTab;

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
        variable.name === variableName
          ? { ...variable, valueSource: locked ? "template" : "user", locked, richText: true }
          : variable,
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

  function setVariableChoiceCatalog(variableName: string, catalogKey: string | null) {
    setStructure((current) => ({
      ...current,
      variables: current.variables.map((variable) => {
        if (variable.name !== variableName) return variable;
        if (catalogKey) {
          const fallbackSource = variable.choiceFallbackSource ??
            (variable.valueSource === "template" || variable.locked ? "template" : "user");
          return {
            ...variable,
            valueSource: "choice",
            choiceCatalogKey: catalogKey,
            choiceFallbackSource: fallbackSource,
            locked: true,
          };
        }
        const fallbackSource = variable.choiceFallbackSource ??
          (variable.locked ? "template" : "user");
        return {
          ...variable,
          valueSource: fallbackSource === "template" ? "template" : undefined,
          choiceCatalogKey: undefined,
          choiceFallbackSource: undefined,
          locked: fallbackSource === "template",
        };
      }),
    }));
  }

  function setGradingColumnRole(loopName: string, fieldName: string, role: GradingColumnRole) {
    setStructure((current) => ({
      ...current,
      loops: current.loops.map((loop) => loop.name !== loopName ? loop : {
        ...loop,
        fields: loop.fields.map((field) => field.name !== fieldName ? field : {
          ...field,
          binding: `grading_${role}`,
          ...(field.semantic ? { semantic: { ...field.semantic, role: `grading_${role}` as const, confirmed: true } } : {}),
          valueSource: role === "percentage" || role === "category" ? "grading" : "user",
          locked: role === "percentage" || role === "category",
        }),
      }),
    }));
  }

  function setGradingRowBinding(loopName: string, index: number, binding: GradingRowBinding) {
    setStructure(current => ({
      ...current,
      loops: current.loops.map(loop => {
        if (loop.name !== loopName) return loop;
        const bindings = (loop.templateRows ?? loop.exampleRows ?? []).map((_, rowIndex) =>
          rowIndex === index ? binding : loop.gradingRowBindings?.[rowIndex] ?? null);
        return { ...loop, gradingRowBindings: bindings };
      }),
    }));
  }

  function setLoopFieldChoiceCatalog(loopName: string, fieldName: string, catalogKey: string | null) {
    setStructure((current) => ({
      ...current,
      loops: current.loops.map((loop) => loop.name !== loopName ? loop : {
        ...loop,
        fields: (loop.fields ?? []).map((field) => {
          if (field.name !== fieldName) return field;
          if (catalogKey) {
            const fallbackSource = field.choiceFallbackSource ??
              (field.valueSource === "template" || field.locked ? "template" : "user");
            return {
              ...field,
              valueSource: "choice",
              choiceCatalogKey: catalogKey,
              choiceFallbackSource: fallbackSource,
              locked: true,
            };
          }
          const fallbackSource = field.choiceFallbackSource ??
            (field.locked ? "template" : "user");
          return {
            ...field,
            valueSource: fallbackSource === "template" ? "template" : undefined,
            choiceCatalogKey: undefined,
            choiceFallbackSource: undefined,
            locked: fallbackSource === "template",
          };
        }),
      }),
    }));
  }

  function setRequirementColumnRole(loopName: string, fieldName: string, role: RequirementColumnRole) {
    setStructure(current => ({ ...current, loops: current.loops.map(loop => loop.name !== loopName ? loop : {
      ...loop, fields: loop.fields.map(field => field.name !== fieldName ? field : {
        ...field, binding: `requirement_${role}`, valueSource: role === "tasks" ? "user" : "calendar", locked: role !== "tasks",
        ...(field.semantic ? { semantic: { ...field.semantic, role: `requirement_${role}` as const, confirmed: true } } : {}),
      }),
    }) }));
  }

  function setRequirementRowBinding(loopName: string, index: number, binding: RequirementRowBinding) {
    setStructure(current => ({ ...current, loops: current.loops.map(loop => loop.name !== loopName ? loop : {
      ...loop, requirementRowBindings: (loop.templateRows ?? loop.exampleRows ?? []).map((_, rowIndex) =>
        rowIndex === index ? binding : loop.requirementRowBindings?.[rowIndex] ?? null),
    }) }));
  }

  function setSemanticRole(id: string, role: TemplateSemanticRole) {
    const update = <T extends { semantic?: { id: string; role: TemplateSemanticRole; confirmed: boolean } }>(entry: T): T =>
      entry.semantic?.id === id ? { ...entry, ...getTemplateColumnDefaults(role), semantic: { ...entry.semantic, role, confirmed: true } } : entry;
    setStructure(current => ({
      ...current,
      variables: current.variables.map(update),
      loops: current.loops.map(loop => ({ ...update(loop), fields: loop.fields.map(update) })),
    }));
  }

  function setReferencePurpose(variableName: string, purpose: "bibliography" | "additional") {
    setStructure(current => ({ ...current, variables: current.variables.map(variable => variable.name === variableName
      ? { ...variable, referencePurpose: purpose } : variable) }));
  }

  function setFieldAlignment(fieldName: string, alignment: TemplateAlignment | undefined, loopName?: string) {
    setStructure(current => ({ ...current,
      variables: current.variables.map(variable => !loopName && variable.name === fieldName
        ? { ...variable, defaultAlignment: alignment } : variable),
      loops: current.loops.map(loop => loop.name !== loopName ? loop : { ...loop,
        fields: loop.fields.map(field => field.name === fieldName ? { ...field, defaultAlignment: alignment } : field),
      }),
    }));
  }

  function handleFieldValueChange(variableName: string, value: string) {
    if (structure.variables.some(field => field.name === variableName && field.binding === "grading_computation")) {
      setStructure(current => ({ ...current, variables: current.variables.map(field => field.name === variableName ? { ...field, gradingTemplate: value } : field) }));
      return;
    }
    setLockedFields((current) => ({ ...current, [variableName]: value }));
  }

  function toggleLoopFieldLock(
    loopName: string,
    fieldName: string,
    locked: boolean,
  ) {
    const next = toggleLoopFieldLockMutation(
      structure,
      lockedFields,
      defaultFields,
      loopName,
      fieldName,
      locked,
    );
    setStructure(next.structure);
    setLockedFields(next.lockedFields);
  }

  function setAllLoopFieldsLock(loopName: string, locked: boolean) {
    const next = setAllLoopFieldLocksMutation(
      structure,
      lockedFields,
      defaultFields,
      loopName,
      locked,
    );
    setStructure(next.structure);
    setLockedFields(next.lockedFields);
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
    setStructure((current) => setVariableAiEnabled(current, variableName, enabled));
  }

  function updateVariableAiPromptHint(variableName: string, promptHint: string) {
    setStructure((current) => setVariableAiPromptHint(current, variableName, promptHint));
  }

  function updateVariableAiDependsOn(variableName: string, dependsOn: string[]) {
    setStructure((current) => setVariableAiDependsOn(current, variableName, dependsOn));
  }

  function toggleLoopAiEnabled(loopName: string, enabled: boolean) {
    setStructure((current) => setLoopAiEnabled(current, loopName, enabled));
  }

  function updateLoopAiPromptHint(loopName: string, promptHint: string) {
    setStructure((current) => setLoopAiPromptHint(current, loopName, promptHint));
  }

  function updateLoopAiDependsOn(loopName: string, dependsOn: string[]) {
    setStructure((current) => setLoopAiDependsOn(current, loopName, dependsOn));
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
    setFieldAlignment,
    setSemanticRole,
    setReferencePurpose,
    structure,
    lockedFields,
    defaultFields,
    activeTab: effectiveActiveTab,
    setActiveTab,
    loopPages,
    setLoopPage,
    toggleVariableLock,
    setVariableChoiceCatalog,
    setGradingColumnRole,
    setGradingRowBinding,
    setRequirementColumnRole,
    setRequirementRowBinding,
    setLoopFieldChoiceCatalog,
    handleFieldValueChange,
    toggleLoopFieldLock,
    setAllLoopFieldsLock,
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
