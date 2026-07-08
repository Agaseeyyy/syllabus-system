import type { TemplateStructure } from "@/modules/templates/types/template-structure";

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
