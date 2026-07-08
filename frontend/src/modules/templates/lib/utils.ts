import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type {
  TemplateClassification,
  TemplateSemanticStructure,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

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
      binding: loop.binding,
      minRows: loop.minRows,
      maxRows: loop.maxRows,
      source: loop.source,
      defaultOnly: loop.defaultOnly,
      rendering: loop.rendering,
      fields: loop.fields.map((f) => ({
        name: f.name,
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
    const extractedRows = extractLoopDefaultRows(loop, semanticStructure);
    const loopDefaults = classification.lockedFields.find(
      (lf) => lf.name === loop.name && Array.isArray(lf.value),
    );
    const mergedDefaultRows = mergeLoopDefaults(
      extractedRows,
      Array.isArray(loopDefaults?.value) ? loopDefaults.value : [],
    );

    if (mergedDefaultRows.length > 0) {
      defaultFields[loop.name] = mergedDefaultRows as LockedFieldsState[string];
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

function isTemplatePlaceholder(value: string) {
  const trimmed = value.trim();
  return /^\{[#/]?[\w]+\}$/.test(trimmed);
}

function extractVariableDefaultValue(
  variable: TemplateClassification["variables"][number],
  semanticStructure: TemplateSemanticStructure | null,
) {
  const source = variable.source;
  if (!semanticStructure || !source || typeof source !== "object") return undefined;

  const sourceObj = source as {
    blockId?: string;
    rowIndex?: number;
    cellIndex?: number;
    clusterIndex?: number;
    clusterEndIndex?: number;
  };

  if (!sourceObj.blockId) return undefined;

  const section = semanticStructure.sections?.find(
    (item) => item.blockId === sourceObj.blockId,
  );
  if (!section) return undefined;

  if (
    section.type === "paragraph" &&
    Number.isInteger(sourceObj.clusterIndex)
  ) {
    const clusters = (section as { textClusters?: string[] }).textClusters ?? [];
    const start = sourceObj.clusterIndex as number;
    const end = Number.isInteger(sourceObj.clusterEndIndex)
      ? (sourceObj.clusterEndIndex as number)
      : start;
    const value = clusters.slice(start, end + 1).join(" ");
    return extractReadableValue(value, [variable.label, variable.name]);
  }

  if (
    section.type === "table" &&
    Number.isInteger(sourceObj.rowIndex) &&
    Number.isInteger(sourceObj.cellIndex)
  ) {
    const rowIndex = sourceObj.rowIndex as number;
    const cellIndex = sourceObj.cellIndex as number;
    const value = section.fullRows?.[rowIndex]?.[cellIndex];
    return extractReadableValue(value, [variable.label, variable.name]);
  }

  return extractReadableValue(section.fullText ?? section.text, [
    variable.label,
    variable.name,
  ]);
}

function extractLoopDefaultRows(
  loop: TemplateClassification["loops"][number],
  semanticStructure: TemplateSemanticStructure | null,
) {
  if (!semanticStructure) return [];

  const source = loop.source;
  if (!source || typeof source !== "object") return [];

  const sourceObj = source as {
    tableBlockId?: string;
    templateRowIndex?: number;
    startBlockId?: string;
    endBlockId?: string;
    loopOver?: "row" | "column" | "paragraph" | "content" | "list";
  };

  if (sourceObj.tableBlockId) {
    const table = semanticStructure.sections?.find(
      (section) => section.blockId === sourceObj.tableBlockId,
    );
    const rows = table?.fullRows ?? table?.cellPreview ?? [];
    const startIndex = Number.isInteger(sourceObj.templateRowIndex)
      ? sourceObj.templateRowIndex
      : 0;

    return rows.slice(startIndex).map((row) => {
      const next: Record<string, string> = {};
      for (const field of loop.fields) {
        if (!field?.name || !Number.isInteger(field.cellIndex)) continue;
        const cellIndex = field.cellIndex as number;
        const value = extractReadableValue(row[cellIndex], [
          field.label,
          field.name,
        ]);
        if (value !== undefined) {
          next[field.name] = value;
        }
      }
      return next;
      });
  }

  if (sourceObj.startBlockId && sourceObj.endBlockId) {
    const fieldName = loop.fields.find((field) => field?.name)?.name;
    if (!fieldName) return [];

    const nestedRows = extractNestedListRows(
      semanticStructure.sections ?? [],
      sourceObj.startBlockId,
      sourceObj.endBlockId,
      fieldName,
    );
    if (nestedRows.length > 0) {
      return nestedRows;
    }

    const group = semanticStructure.listGroups?.find(
      (item) =>
        item.startBlockId === sourceObj.startBlockId &&
        item.endBlockId === sourceObj.endBlockId,
    );

    return (group?.items ?? []).map((item) => ({
      [fieldName]: extractReadableValue(item.fullText ?? item.text),
    }));
  }

  return [];
}

function mergeLoopDefaults(
  extractedRows: Array<Record<string, unknown>>,
  storedRows: Array<Record<string, unknown>>,
) {
  const maxLength = Math.max(extractedRows.length, storedRows.length);
  const merged: Array<Record<string, unknown>> = [];

  for (let index = 0; index < maxLength; index++) {
    merged.push(
      mergeLoopRowDefaults(
        extractedRows[index] ?? {},
        storedRows[index] ?? {},
      ),
    );
  }

  return merged.filter((row) => Object.keys(row).length > 0);
}

function mergeLoopRowDefaults(
  extractedRow: Record<string, unknown>,
  storedRow: Record<string, unknown>,
) {
  const merged = cloneLockedValue(extractedRow) as Record<string, unknown>;

  for (const [key, storedValue] of Object.entries(storedRow)) {
    const extractedValue = merged[key];

    if (Array.isArray(extractedValue) && Array.isArray(storedValue)) {
      merged[key] = mergeLoopDefaults(
        extractedValue as Array<Record<string, unknown>>,
        storedValue as Array<Record<string, unknown>>,
      );
      continue;
    }

    merged[key] = cloneLockedValue(storedValue);
  }

  return merged;
}

function extractNestedListRows(
  sections: NonNullable<TemplateSemanticStructure["sections"]>,
  startBlockId: string,
  endBlockId: string,
  fieldName: string,
) {
  const startIndex = sections.findIndex(
    (section) => section.blockId === startBlockId,
  );
  const endIndex = sections.findIndex((section) => section.blockId === endBlockId);

  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
    return [];
  }

  const listSections = sections.slice(startIndex, endIndex + 1).filter(
    (section) => section.type === "paragraph",
  );
  if (listSections.length === 0) return [];

  const roots: Array<Record<string, unknown>> = [];
  const stack: Array<{
    level: number;
    item: Record<string, unknown>;
  }> = [];

  for (const section of listSections) {
    const text = extractReadableValue(section.fullText ?? section.text);
    if (!text) continue;

    const level = getListItemLevel(section);
    if (level === null) continue;
    const item: Record<string, unknown> = { [fieldName]: text };

    while (stack.length > 0 && level <= stack[stack.length - 1].level) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(item);
    } else {
      const parent = stack[stack.length - 1].item;
      const children = Array.isArray(parent.children) ? parent.children : [];
      parent.children = [...children, item];
    }

    stack.push({ level, item });
  }

  return roots;
}

function getListItemLevel(
  section: NonNullable<TemplateSemanticStructure["sections"]>[number],
): number | null {
  const listLevel = section.list?.level;
  if (typeof listLevel === "number" && Number.isInteger(listLevel)) {
    return listLevel;
  }

  const text = String(section.fullText ?? section.text ?? "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!text) return null;

  const match = text.match(/^\s*(\d+(?:\.\d+)+)(?:[.)])?(?:\s+|$)/);
  if (!match) return null;

  return match[1].split(".").length - 1;
}

function cloneLockedValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => cloneLockedValue(item));
  }

  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneLockedValue(item)]),
    );
  }

  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function extractReadableValue(
  value: unknown,
  labels: Array<string | undefined> = [],
) {
  const text = String(value ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) return "";

  const colonIndex = text.indexOf(":");
  if (colonIndex === -1) return text;

  const left = text.slice(0, colonIndex).trim();
  const right = text.slice(colonIndex + 1).trim();

  if (left && right) {
    const normalizedLeft = normalizeTextKey(left);
    const normalizedCandidates = labels
      .filter(Boolean)
      .map((label) => normalizeTextKey(label as string));

    if (
      normalizedCandidates.some(
        (candidate) =>
          normalizedLeft === candidate ||
          normalizedLeft.endsWith(candidate) ||
          normalizedLeft.includes(candidate),
      )
    ) {
      return right;
    }
  }

  return text;
}

function normalizeTextKey(value: string) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function structureHasSourceMetadata(structure: TemplateStructure) {
  return (
    (structure.variables ?? []).some((variable) => Boolean(variable.source)) ||
    (structure.loops ?? []).some(
      (loop) =>
        Boolean(loop.source) &&
        (loop.fields ?? []).some((field) => Boolean(field.name)),
    )
  );
}

export function buildClassificationFromStructure(
  structure: TemplateStructure,
  lockedFields: Record<string, unknown>,
) {
  return {
    variables: (structure.variables ?? []).map((variable) => ({
      ...variable,
      locked: Boolean(variable.locked),
    })),
    loops: (structure.loops ?? []).map((loop) => ({
      ...loop,
      minRows: loop.minRows ?? 1,
      maxRows: loop.maxRows ?? 40,
      fields: (loop.fields ?? []).map((field) => ({
        ...field,
        locked: Boolean(field.locked),
      })),
    })),
    lockedFields: Object.entries(lockedFields ?? {})
      .filter(([, value]) => typeof value === "string" || Array.isArray(value))
      .map(([name, value]) => ({ name, value })),
    removeBlocks: (structure as any).removeBlocks,
  };
}

export function mergeEditedStructureIntoClassification(
  classification: any,
  structure: any,
  lockedFields: Record<string, unknown>,
) {
  const originalVariables = new Map<string, any>(
    (classification.variables ?? []).map((variable: any) => [
      variable.name,
      variable,
    ]),
  );
  const originalLoops = new Map<string, any>(
    (classification.loops ?? []).map((loop: any) => [loop.name, loop]),
  );

  return {
    ...classification,
    variables: (structure.variables ?? []).flatMap((variable: any) => {
      const original = originalVariables.get(variable.name);
      if (!original?.source) return [];

      return [
        {
          ...original,
          name: variable.name,
          locked: Boolean(variable.locked),
          defaultOnly: variable.defaultOnly ?? original.defaultOnly,
          richText: variable.richText ?? original.richText,
          binding: variable.locked
            ? original.binding || "locked_value"
            : "user_input",
        },
      ];
    }),
    loops: (structure.loops ?? []).flatMap((loop: any) => {
      const original = originalLoops.get(loop.name);
      if (!original?.source) return [];

      const originalFields = new Map<string, any>(
        (original.fields ?? []).map((field: any) => [field.name, field]),
      );

      return [
        {
          ...original,
          name: loop.name,
          minRows: loop.minRows ?? original.minRows ?? 1,
          maxRows: loop.maxRows ?? original.maxRows ?? 40,
          defaultOnly: loop.defaultOnly ?? original.defaultOnly,
          rendering: loop.rendering ?? original.rendering,
          fields: (loop.fields ?? []).flatMap((field: any) => {
            const originalField = originalFields.get(field.name);
            return [
              {
                ...(originalField ?? {}),
                name: field.name,
                label: field.label ?? originalField?.label,
                cellIndex: field.cellIndex ?? originalField?.cellIndex,
                binding: field.binding ?? originalField?.binding,
                richText: field.richText ?? originalField?.richText,
                locked: Boolean(field.locked),
              },
            ];
          }),
        },
      ];
    }),
    lockedFields: Object.entries(lockedFields)
      .filter(([, value]) => typeof value === "string" || Array.isArray(value))
      .map(([name, value]) => ({ name, value })),
  };
}
