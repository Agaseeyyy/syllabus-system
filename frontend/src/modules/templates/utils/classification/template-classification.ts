import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type {
  TemplateClassification,
  TemplateSemanticStructure,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import { extractLoopDefaultRows, extractVariableDefaultValue } from "./extract-default-values";
import { mergeLoopDefaults } from "./merge-loop-defaults";
import { cloneLockedValue, isTemplatePlaceholder } from "./value-utils";

export function classificationToStructure(classification: TemplateClassification): {
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
} {
  return classificationToStructureWithDefaults(classification, null);
}

export function classificationToStructureWithDefaults(
  classification: TemplateClassification,
  semanticStructure: TemplateSemanticStructure | null,
): {
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
} {
  const loopFieldNames = new Set(
    classification.loops.flatMap((loop) => loop.fields.map((f) => f.name)),
  );
  const loopNames = new Set(classification.loops.map((loop) => loop.name));
  const variableNames = new Set(classification.variables.map((v) => v.name));

  const extraLockedFields = classification.lockedFields.filter(
    (lf) =>
      !variableNames.has(lf.name) &&
      !loopFieldNames.has(lf.name) &&
      !loopNames.has(lf.name),
  );

  const structure: TemplateStructure = {
    variables: [
      ...classification.variables.map((v) => ({
        name: v.name,
        locked: v.locked,
        binding: v.binding,
        source: v.source,
        defaultOnly: v.defaultOnly,
        richText: v.richText,
      })),
      ...extraLockedFields.map((lf) => ({
        name: lf.name,
        locked: true,
      })),
    ],
    loops: classification.loops.map((loop) => ({
      name: loop.name,
      label: loop.label,
      binding: loop.binding,
      minRows: loop.minRows,
      maxRows: loop.maxRows,
      source: loop.source,
      defaultOnly: loop.defaultOnly,
      rendering: loop.rendering,
      fields: loop.fields.map((f) => ({
        name: f.name,
        label: f.label,
        locked: f.locked ?? false,
        binding: f.binding,
        cellIndex: f.cellIndex,
        richText: f.richText,
      })),
    })),
    removeBlocks: classification.removeBlocks,
  };

  const lockedFields: LockedFieldsState = {};
  const defaultFields: LockedFieldsState = {};
  const lockedValuesByName = new Map(
    classification.lockedFields.map((field) => [field.name, field.value]),
  );

  for (const variable of classification.variables) {
    const lockedValue = lockedValuesByName.get(variable.name);
    const extractedValue = extractVariableDefaultValue(
      variable,
      semanticStructure,
    );

    const defaultValue =
      typeof lockedValue === "string" && lockedValue.trim() !== ""
        ? lockedValue
        : extractedValue;

    if (defaultValue !== undefined) {
      defaultFields[variable.name] = defaultValue;
    }

    if (variable.locked) {
      lockedFields[variable.name] =
        typeof lockedValue === "string"
          ? lockedValue
          : defaultValue ?? "";
    }
  }

  for (const lf of classification.lockedFields) {
    if (Array.isArray(lf.value)) {
      defaultFields[lf.name] = cloneLockedValue(lf.value) as LockedFieldsState[string];
      continue;
    }

    const isInLoop = classification.loops.some((loop) =>
      loop.fields.some((f) => f.name === lf.name),
    );
    if (!isInLoop && lockedFields[lf.name] === undefined) {
      defaultFields[lf.name] = lf.value;
      lockedFields[lf.name] = lf.value;
    }
  }

  for (const loop of classification.loops) {
    const loopDefaults = classification.lockedFields.find(
      (lf) => lf.name === loop.name && Array.isArray(lf.value),
    );
    const extractedRows = extractLoopDefaultRows(loop, semanticStructure);
    const finalDefaultRows =
      Array.isArray(loopDefaults?.value) && loopDefaults.value.length > 0
        ? (loopDefaults.value as Record<string, string>[])
        : mergeLoopDefaults(
            extractedRows,
            Array.isArray(loopDefaults?.value) ? loopDefaults.value : [],
          );

    if (finalDefaultRows.length > 0) {
      defaultFields[loop.name] = finalDefaultRows as LockedFieldsState[string];
    }

    const lockedLoopFields = loop.fields.filter((f) => f.locked);
    if (lockedLoopFields.length === 0) continue;

    const row: Record<string, string> = {};
    for (const field of lockedLoopFields) {
      const currentValue = mergedDefaultRows[0]?.[field.name];
      let value = typeof currentValue === "string" ? currentValue : "";
      const match = classification.lockedFields.find(
        (lf) =>
          lf.name === field.name ||
          lf.name === field.name + "s" ||
          lf.name.replace(/s$/, "") === field.name,
      );
      if (match && typeof match.value === "string") {
        value = isTemplatePlaceholder(match.value) ? "" : match.value;
      }
      row[field.name] = value;
    }

    lockedFields[loop.name] = [row];
  }

  return { structure, lockedFields, defaultFields };
}
