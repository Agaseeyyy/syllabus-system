import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type { TemplateSemanticMapping } from "@syllabus-system/shared";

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
  // Same-named variables can accumulate when a structure is saved and
  // recompiled repeatedly (e.g. course_name targeting both the title and
  // the course info cell). Keep only one variable per exact source.
  const seenSources = new Set<string>();
  const variables = (structure.variables ?? []).filter((variable) => {
    const source = variable.source;
    const key =
      typeof source === "object" && source !== null
        ? JSON.stringify(source)
        : variable.name;
    if (seenSources.has(key)) return false;
    seenSources.add(key);
    return true;
  });

  return {
    variables: variables.map((variable) => ({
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
    removeBlocks: structure.removeBlocks,
    // Residual author paragraphs the analysis flagged for removal, addressed by
    // body element index. It travels with the save for the same reason
    // removeBlocks does: the compiled structure is what the build reads.
    removeBodyIndices: structure.removeBodyIndices,
    // Carry document-order grouping metadata through the save so the sidebar
    // keeps sequential sections after refresh. Without it, compile persists
    // empty arrays and the UI falls back to position-based ordering, which
    // scrambles numbered sections when unnumbered ones sit between them.
    sectionOrder: structure.sectionOrder,
    sections: structure.sections,
  };
}

interface ClassificationVariable {
  resourceContent?: "tools" | "references" | "mixed";
  referencePurpose?: "bibliography" | "additional";
  semantic?: TemplateSemanticMapping;
  name: string;
  label?: string;
  source?: { blockId?: string; rowIndex?: number; cellIndex?: number; clusterIndex?: number; clusterEndIndex?: number };
  locked?: boolean;
  binding?: string;
  richText?: boolean;
  defaultOnly?: boolean;
  value?: string;
  reason?: string;
}

interface ClassificationLoop {
  semantic?: TemplateSemanticMapping;
  binding?: string;
  valueSource?: "template" | "program" | "course" | "grading" | "calendar" | "choice" | "user";
  choiceCatalogKey?: string;
  required?: boolean;
  name: string;
  label?: string;
  source?: { tableBlockId?: string; templateRowIndex?: number };
  fields?: ClassificationField[];
  minRows?: number;
  maxRows?: number;
  defaultOnly?: boolean;
  rendering?: unknown;
  templateRows?: TemplateStructure["loops"][number]["templateRows"];
  outcomeLayout?: TemplateStructure["loops"][number]["outcomeLayout"];
  requirementPeriodContinuations?: boolean[];
  requirementRowBindings?: TemplateStructure["loops"][number]["requirementRowBindings"];
  topicSdgFieldId?: string | null;
  gradingRowBindings?: TemplateStructure["loops"][number]["gradingRowBindings"];
  exampleRows?: Record<string, string>[];
  aiConfig?: unknown;
}

interface ClassificationField {
  semantic?: TemplateSemanticMapping;
  name: string;
  label?: string;
  cellIndex?: number;
  binding?: string;
  richText?: boolean;
  locked?: boolean;
}

export function mergeEditedStructureIntoClassification(
  classification: { variables?: ClassificationVariable[]; loops?: ClassificationLoop[]; lockedFields?: unknown[]; removeBlocks?: string[]; removeBodyIndices?: number[] },
  structure: TemplateStructure,
  lockedFields: Record<string, unknown>,
) {
  const originalVariables = new Map<string, ClassificationVariable[]>();
  for (const variable of classification.variables ?? []) {
    const key = variable.name;
    if (!originalVariables.has(key)) {
      originalVariables.set(key, []);
    }
    originalVariables.get(key)!.push(variable);
  }
  const originalLoops = new Map<string, ClassificationLoop>(
    (classification.loops ?? []).map((loop) => [loop.name, loop]),
  );

  const usedOriginals = new Map<string, number>();
  const mergeVariable = (
    variable: TemplateStructure["variables"][number],
  ) => {
    const originals = originalVariables.get(variable.name) ?? [];
    const usedCount = usedOriginals.get(variable.name) ?? 0;
    const original = originals[usedCount];
    if (!original?.source) return null;
    usedOriginals.set(variable.name, usedCount + 1);
    return {
      ...original,
      name: variable.name,
      resourceContent: variable.resourceContent ?? original.resourceContent,
      referencePurpose: variable.referencePurpose ?? original.referencePurpose,
      semantic: variable.semantic,
      valueSource: variable.valueSource,
      choiceCatalogKey: variable.choiceCatalogKey,
      choiceFallbackSource: variable.choiceFallbackSource,
      required: variable.required,
      locked: Boolean(variable.locked),
      defaultOnly: variable.defaultOnly ?? original.defaultOnly,
      richText: variable.richText ?? original.richText,
      binding: variable.valueSource ? variable.binding : variable.locked
        ? original.binding || "locked_value"
        : "user_input",
      aiConfig: (variable as unknown as { aiConfig?: unknown }).aiConfig ?? (original as unknown as { aiConfig?: unknown }).aiConfig,
      exampleContent:
        (variable as unknown as { exampleContent?: string }).exampleContent ??
        (original as unknown as { exampleContent?: string }).exampleContent,
    };
  };

  return {
    ...classification,
    variables: (structure.variables ?? [])
      .map(mergeVariable)
      .filter((variable): variable is NonNullable<typeof variable> => variable !== null),
    loops: (structure.loops ?? []).flatMap((loop): ClassificationLoop[] => {
      const original = originalLoops.get(loop.name);
      if (!original?.source) {
        if (!loop.source) return [];
        return [
          {
            templateRows: loop.templateRows,
            outcomeLayout: loop.outcomeLayout,
            requirementPeriodContinuations: loop.requirementPeriodContinuations,
            requirementRowBindings: loop.requirementRowBindings,
            gradingRowBindings: loop.gradingRowBindings,
            name: loop.name,
            semantic: loop.semantic,
            topicSdgFieldId: loop.topicSdgFieldId,
            binding: loop.binding,
            valueSource: loop.valueSource,
            choiceCatalogKey: loop.choiceCatalogKey,
            required: loop.required,
            label: (loop as unknown as { label?: string }).label,
            source: loop.source as
              | { tableBlockId?: string; templateRowIndex?: number }
              | undefined,
            minRows: loop.minRows ?? 1,
            maxRows: loop.maxRows ?? 40,
            defaultOnly: loop.defaultOnly,
            rendering: (loop as unknown as { rendering?: unknown }).rendering,
            fields: (loop.fields ?? []).map((f) => ({
              name: f.name,
              semantic: f.semantic,
              valueSource: f.valueSource,
              choiceCatalogKey: f.choiceCatalogKey,
              choiceFallbackSource: f.choiceFallbackSource,
              required: f.required,
              label: (f as unknown as { label?: string }).label,
              cellIndex: (f as unknown as { cellIndex?: number }).cellIndex,
              locked: Boolean((f as unknown as { locked?: boolean }).locked),
              binding: (f as unknown as { binding?: string }).binding,
              richText: (f as unknown as { richText?: boolean }).richText,
            })),
            aiConfig: (loop as unknown as { aiConfig?: unknown }).aiConfig,
            exampleRows: (loop as unknown as { exampleRows?: Record<string, string>[] }).exampleRows,
          },
        ];
      }

      const originalFields = new Map<string, ClassificationField>(
        (original.fields ?? []).map((field) => [field.name, field]),
      );

      return [
        {
          ...original,
          templateRows: loop.templateRows ?? original.templateRows,
          outcomeLayout: loop.outcomeLayout ?? original.outcomeLayout,
          requirementPeriodContinuations: loop.requirementPeriodContinuations ?? original.requirementPeriodContinuations,
          requirementRowBindings: loop.requirementRowBindings ?? original.requirementRowBindings,
          gradingRowBindings: loop.gradingRowBindings ?? original.gradingRowBindings,
          name: loop.name,
          semantic: loop.semantic,
          topicSdgFieldId: loop.topicSdgFieldId === undefined ? original.topicSdgFieldId : loop.topicSdgFieldId,
          binding: loop.binding,
          valueSource: loop.valueSource,
          choiceCatalogKey: loop.choiceCatalogKey,
          required: loop.required,
          minRows: loop.minRows ?? original.minRows ?? 1,
          maxRows: loop.maxRows ?? original.maxRows ?? 40,
          defaultOnly: loop.defaultOnly ?? original.defaultOnly,
          rendering: loop.rendering ?? original.rendering,
          exampleRows:
            (loop as unknown as { exampleRows?: Record<string, string>[] }).exampleRows ??
            original.exampleRows,
          fields: (loop.fields ?? []).flatMap((field) => {
            const originalField = originalFields.get(field.name);
            return [
              {
                ...(originalField ?? {}),
                name: field.name,
                semantic: field.semantic,
                valueSource: field.valueSource,
                choiceCatalogKey: field.choiceCatalogKey,
                choiceFallbackSource: field.choiceFallbackSource,
                required: field.required,
                label: originalField?.label ?? field.name,
                cellIndex: field.cellIndex ?? originalField?.cellIndex,
                binding: field.binding ?? originalField?.binding,
                richText: field.richText ?? originalField?.richText,
                locked: Boolean(field.locked),
              },
            ];
          }),
          aiConfig: (loop as unknown as { aiConfig?: unknown }).aiConfig ?? (original as unknown as { aiConfig?: unknown }).aiConfig,
        },
      ];
    }),
    lockedFields: Object.entries(lockedFields)
      .filter(([, value]) => typeof value === "string" || Array.isArray(value))
      .map(([name, value]) => ({ name, value })),
  };
}
