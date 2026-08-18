import type {
  TemplateClassification,
  TemplateSemanticStructure,
} from "@/modules/templates/types/template-classification";
import { extractReadableValue } from "./value-utils";

export function extractVariableDefaultValue(
  variable: TemplateClassification["variables"][number],
  semanticStructure: TemplateSemanticStructure | null,
) {
  const source = variable.source;
  if (!semanticStructure || !source || typeof source !== "object") return undefined;

  const sourceObj = source as {
    blockId?: string;
    rowIndex?: number;
    cellIndex?: number;
    cellEndIndex?: number;
    clusterIndex?: number;
    clusterEndIndex?: number;
    startBlockId?: string;
    endBlockId?: string;
  };

  // Section/range variable: join the block range's text as the default.
  if (!sourceObj.blockId && sourceObj.startBlockId && sourceObj.endBlockId) {
    const sections = semanticStructure.sections ?? [];
    const start = sections.findIndex(
      (item) => item.blockId === sourceObj.startBlockId,
    );
    const end = sections.findIndex(
      (item) => item.blockId === sourceObj.endBlockId,
    );
    if (start !== -1 && end !== -1 && end >= start) {
      const text = sections
        .slice(start, end + 1)
        .map((item) => item.fullText ?? item.text ?? "")
        .filter(Boolean)
        .join("\n");
      return extractReadableValue(text, [variable.label, variable.name]);
    }
    return undefined;
  }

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
    const row = section.fullRows?.[rowIndex] ?? section.cellPreview?.[rowIndex];
    const endIndex = Number.isInteger(sourceObj.cellEndIndex)
      ? Math.min(sourceObj.cellEndIndex as number, (row?.length ?? cellIndex + 1) - 1)
      : cellIndex;
    const value = (row ?? [])
      .slice(cellIndex, endIndex + 1)
      .filter((cell) => typeof cell === "string" && cell.trim())
      .join(" ");
    return extractReadableValue(value, [variable.label, variable.name]);
  }

  return extractReadableValue(section.fullText ?? section.text, [
    variable.label,
    variable.name,
  ]);
}

export function extractLoopDefaultRows(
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
      ? sourceObj.templateRowIndex!
      : 0;

    const detectedSubHeaderIndices: number[] = [];
    for (let i = startIndex + 1; i < rows.length; i++) {
      const row = rows[i];
      const firstCell = (row[0] || "").trim();
      const prevRow = rows[i - 1];
      const prevFirstCell = (prevRow ? (prevRow[0] || "").trim() : "");
      if (firstCell.length > 2 && prevFirstCell === "" && !firstCell.includes(":")) {
        detectedSubHeaderIndices.push(i);
      }
    }

    const endIndex =
      detectedSubHeaderIndices.length > 0 ? detectedSubHeaderIndices[0] : rows.length;

    return rows.slice(startIndex, endIndex).map((row) => {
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

export function extractNestedListRows(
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

export function getListItemLevel(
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
