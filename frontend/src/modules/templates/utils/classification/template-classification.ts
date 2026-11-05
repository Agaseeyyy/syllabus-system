import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type {
  TemplateClassification,
  TemplateSemanticStructure,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import { cloneLockedValue } from "./value-utils";

export function classificationToStructureWithDefaults(
  classification: TemplateClassification,
  _semanticStructure: TemplateSemanticStructure | null,
): {
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
} {
  const loops = classification?.loops ?? [];
  const variables = classification?.variables ?? [];
  const lockedFieldsList = classification?.lockedFields ?? [];

  const loopFieldNames = new Set(
    loops.flatMap((loop) => (loop.fields ?? []).map((f) => f.name)),
  );
  const loopNames = new Set(loops.map((loop) => loop.name));
  const variableNames = new Set(variables.map((v) => v.name));

  const extraLockedFields = lockedFieldsList.filter(
    (lf) =>
      !variableNames.has(lf.name) &&
      !loopFieldNames.has(lf.name) &&
      !loopNames.has(lf.name),
  );

  const structure: TemplateStructure = {
    variables: [
      ...variables.map((v) => ({
        name: v.name,
        semantic: v.semantic,
        valueSource: v.valueSource,
        choiceCatalogKey: v.choiceCatalogKey,
        choiceFallbackSource: v.choiceFallbackSource,
        required: v.required,
        label: v.label,
        locked: Boolean(v.locked),
        binding: v.binding,
        source: v.source,
        defaultOnly: v.defaultOnly,
        richText: Boolean(v.richText),
        aiConfig: v.aiConfig,
        exampleContent: v.exampleContent,
        resourceContent: v.resourceContent,
        referencePurpose: v.referencePurpose,
      })),
      ...extraLockedFields.map((lf) => ({
        name: lf.name,
        locked: true,
      })),
    ],
    loops: loops.map((loop) => ({
      name: loop.name,
      semantic: loop.semantic,
      topicSdgFieldId: loop.topicSdgFieldId,
      valueSource: loop.valueSource,
      choiceCatalogKey: loop.choiceCatalogKey,
      required: loop.required,
      label: loop.label,
      binding: loop.binding,
      minRows: loop.minRows,
      maxRows: loop.maxRows,
      source: loop.source,
      defaultOnly: loop.defaultOnly,
      rendering: loop.rendering,
      protectedColIndices: loop.protectedColIndices,
      geometry: loop.geometry ?? null,
      aiConfig: loop.aiConfig,
      exampleRows: loop.exampleRows,
      templateRows: loop.templateRows,
      outcomeLayout: loop.outcomeLayout,
      requirementPeriodContinuations: loop.requirementPeriodContinuations,
      requirementRowBindings: loop.requirementRowBindings,
      gradingRowBindings: loop.gradingRowBindings,
      fields: (loop.fields ?? []).map((f) => ({
        name: f.name,
        semantic: f.semantic,
        valueSource: f.valueSource,
        choiceCatalogKey: f.choiceCatalogKey,
        choiceFallbackSource: f.choiceFallbackSource,
        required: f.required,
        label: f.label,
        locked: f.locked ?? false,
        binding: f.binding,
        cellIndex: f.cellIndex,
        richText: f.richText,
      })),
    })),
    removeBlocks: classification?.removeBlocks,
    removeBodyIndices: classification?.removeBodyIndices,
    sectionOrder: classification?.sectionOrder,
    sections: classification?.sections,
  };

  const lockedFields: LockedFieldsState = {};
  const defaultFields: LockedFieldsState = {};

  for (const lf of lockedFieldsList) {
    if (Array.isArray(lf.value)) {
      defaultFields[lf.name] = cloneLockedValue(lf.value) as LockedFieldsState[string];
    } else if (typeof lf.value === "string") {
      defaultFields[lf.name] = lf.value;
    }
  }

  for (const variable of variables) {
    if (variable.locked && defaultFields[variable.name] !== undefined) {
      lockedFields[variable.name] = defaultFields[variable.name];
    }
  }

  for (const loop of loops) {
    const lockedLoopFields = (loop.fields ?? []).filter((f) => f.locked);
    if (lockedLoopFields.length === 0) continue;

    const loopDefaults = defaultFields[loop.name];
    if (Array.isArray(loopDefaults) && loopDefaults.length > 0) {
      lockedFields[loop.name] = loopDefaults;
    } else {
      const row: Record<string, string> = {};
      for (const field of lockedLoopFields) {
        row[field.name] = "";
      }
      lockedFields[loop.name] = [row];
    }
  }

  return { structure, lockedFields, defaultFields };
}
