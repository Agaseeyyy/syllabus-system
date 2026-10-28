import { isAiEditableTemplateField } from "@syllabus-system/shared";

import type { CopilotWarning, ScheduleCoverage } from "@/modules/syllabus/types/ai";
import type { SyllabusContents, TemplateLoop, TemplateStructure } from "@/shared/types/syllabus";
import { computeScheduleCoverage } from "./schedule-coverage";
import { plainText } from "./plain-text";

function describeWeeks(weeks: number[]): string {
  if (weeks.length === 1) return `Week ${weeks[0]}`;
  if (weeks.length === 2) return `Weeks ${weeks[0]} and ${weeks[1]}`;
  const rest = weeks.length - 2;
  return `Weeks ${weeks[0]}, ${weeks[1]} and ${rest} other${rest === 1 ? "" : "s"}`;
}

function scheduleWarning(coverage: ScheduleCoverage | null): CopilotWarning | null {
  if (!coverage) return null;
  if (coverage.overTerm) {
    return {
      id: "schedule",
      title: "Schedule exceeds the term",
      detail: `The plan runs through Week ${coverage.coveredThrough}, but the term is ${coverage.termWeeks} weeks.`,
    };
  }
  const uncovered = [...coverage.gaps, ...coverage.missingWeeks].sort((a, b) => a - b);
  if (uncovered.length === 0) return null;
  const first = uncovered[0];
  return {
    id: "schedule",
    title: coverage.missingWeeks.length > 0 ? "Schedule is short of the term" : "Schedule has a gap",
    detail: `${coverage.coveredWeeks} of ${coverage.termWeeks} weeks are scheduled. ${describeWeeks(uncovered)} ${uncovered.length === 1 ? "is" : "are"} not covered.`,
    action: {
      label: `Add Week ${first}`,
      instruction: `Add a row for Week ${first} about a practical application of the course topics.`,
    },
  };
}

function emptyCellStats(contents: SyllabusContents | null | undefined, structure: TemplateStructure | null | undefined) {
  let cells = 0;
  let sections = 0;
  let firstLabel: string | null = null;
  for (const loop of structure?.loops ?? []) {
    if (loop.aiConfig?.enabled === false) continue;
    if (loop.semantic?.confirmed && loop.semantic.role === "references") continue;
    const rows = contents?.[loop.name];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const fields = (loop.fields ?? []).filter((field) => isAiEditableTemplateField(field, loop));
    if (fields.length === 0) continue;
    let empty = 0;
    for (const row of rows) {
      for (const field of fields) {
        if (!plainText(row?.[field.name])) empty += 1;
      }
    }
    if (empty > 0) {
      cells += empty;
      sections += 1;
      firstLabel ??= loop.label ?? loop.name;
    }
  }
  return { cells, sections, firstLabel };
}

function referenceEntry(structure: TemplateStructure | null | undefined) {
  return [...(structure?.loops ?? []), ...(structure?.variables ?? [])].find((entry) =>
    entry.semantic?.confirmed && entry.semantic.role === "references" && entry.aiConfig?.enabled !== false);
}

function referenceSectionEmpty(
  entry: NonNullable<ReturnType<typeof referenceEntry>>,
  contents: SyllabusContents | null | undefined,
): boolean {
  const value = contents?.[entry.name];
  if (!Array.isArray(value)) return !plainText(value);
  const loop = entry as TemplateLoop;
  const fields = (loop.fields ?? []).filter((field) => isAiEditableTemplateField(field, loop));
  return value.length === 0 || value.every((row) => fields.every((field) => !plainText(row?.[field.name])));
}

export function computeCopilotWarnings({
  contents,
  structure,
  termWeeks,
}: {
  contents: SyllabusContents | null | undefined;
  structure: TemplateStructure | null | undefined;
  termWeeks: number | null | undefined;
}): CopilotWarning[] {
  const warnings: CopilotWarning[] = [];
  const schedule = scheduleWarning(computeScheduleCoverage({ contents, structure, termWeeks }));
  if (schedule) warnings.push(schedule);

  const empty = emptyCellStats(contents, structure);
  if (empty.cells > 0 && empty.firstLabel) {
    warnings.push({
      id: "empty_fields",
      title: "Empty cells remain",
      detail: `${empty.cells} empty cell${empty.cells === 1 ? "" : "s"} across ${empty.sections} section${empty.sections === 1 ? "" : "s"}.`,
      action: {
        label: "Fill empty cells",
        instruction: `Fill every empty cell in ${empty.firstLabel} without changing existing content.`,
      },
    });
  }

  const references = referenceEntry(structure);
  if (references && referenceSectionEmpty(references, contents)) {
    warnings.push({
      id: "references",
      title: "No references added",
      detail: "The references section is empty.",
      action: {
        label: "Add references",
        instruction: "Generate a complete reference list for this course from the library catalog.",
      },
    });
  }
  return warnings;
}
