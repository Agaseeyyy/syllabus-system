import { describe, expect, it } from "vitest";
import { mergeAiSuggestion, hasAiAuthoredContent } from "@/modules/syllabus/utils/mappers/ai-suggestion-merge";
import type { TemplateStructure } from "@/modules/syllabus/types/syllabus";
import { getEditableSections, isLoopFieldReadOnly } from "@/modules/syllabus/utils/syllabus-sections";
import { isEditableAutofillField } from "@syllabus-system/shared";

const structure: TemplateStructure = { variables: [
  { name: "auto_title", locked: false, valueSource: "course" },
  { name: "fixed_note", locked: true },
  { name: "authored_note", locked: false, valueSource: "user" },
], loops: [{ name: "renamed_grid", valueSource: "calendar", fields: [
  { name: "first_column", valueSource: "calendar", locked: false },
  { name: "middle_column", valueSource: "user", locked: false },
  { name: "last_column", valueSource: "calendar", locked: false },
] }] };
const contents = { auto_title: "Course title", fixed_note: "Institution note", authored_note: "",
  renamed_grid: [{ first_column: "Midterm", middle_column: "", last_column: "August to October", _rowId: "stable-row", _sdgIds: "[]" }] };

describe("human autofill editing", () => {
  it("keeps every managed scalar read-only except a bound course description", () => {
    const variables: TemplateStructure["variables"] = [
      { name: "title", binding: "course_title", valueSource: "course", locked: false },
      { name: "code", binding: "course_code", valueSource: "course", locked: false },
      { name: "units", binding: "credit_units", valueSource: "course", locked: false },
      { name: "program", valueSource: "program", locked: false },
      { name: "grading", valueSource: "grading", locked: false },
      { name: "year", valueSource: "calendar", locked: false },
      { name: "renamed_overview", binding: "course_description", valueSource: "course", locked: false },
      { name: "course_description", binding: "user_input", valueSource: "template", locked: true },
      { name: "consultation", valueSource: "user", locked: false },
    ];
    const sections = getEditableSections({ variables, loops: [] });
    expect(sections.map(section => section.kind === "variable" && section.readOnly)).toEqual([true, true, true, true, true, true, false, true, false]);
    expect(variables.filter(isEditableAutofillField).map(field => field.name)).toEqual(["renamed_overview"]);
  });

  it("locks managed loop columns while retaining user-authored columns and choices", () => {
    const loop = structure.loops![0];
    expect(loop.fields!.map(field => isLoopFieldReadOnly(loop, field))).toEqual([true, false, true]);
    expect(isLoopFieldReadOnly(loop, { name: "outcome", valueSource: "program", locked: false })).toBe(true);
    expect(isLoopFieldReadOnly(loop, { name: "choice", valueSource: "choice", locked: false })).toBe(false);
    expect(isLoopFieldReadOnly({ ...loop, valueSource: "grading" }, { name: "percentage", locked: false })).toBe(true);
  });
});

describe("AI suggestion ownership", () => {
  it("does not treat managed defaults or private row metadata as authored content", () => {
    expect(hasAiAuthoredContent(contents, "renamed_grid", structure)).toBe(false);
    expect(hasAiAuthoredContent(contents, "auto_title", structure)).toBe(false);
    expect(hasAiAuthoredContent(contents, "fixed_note", structure)).toBe(false);
  });
  it("still requires a server proposal when any AI-editable target is authored", () => {
    expect(hasAiAuthoredContent({ ...contents, authored_note: "Preserve this" }, "authored_note", structure)).toBe(true);
    expect(hasAiAuthoredContent({ ...contents, renamed_grid: [{ ...contents.renamed_grid[0], middle_column: "Instructor task" }] }, "renamed_grid", structure)).toBe(true);
  });
  it("fills only the editable columns, preserving defaults and row identities even if the model supplies replacements", () => {
    const merged = mergeAiSuggestion(contents, { renamed_grid: [{ first_column: "Wrong period", middle_column: "New task", last_column: "Wrong timeframe", _rowId: "model-row" }] }, structure,
      { renamed_grid: contents.renamed_grid });
    expect(merged.renamed_grid).toEqual([{ ...contents.renamed_grid[0], middle_column: "New task" }]);
    expect(contents.renamed_grid[0].middle_column).toBe("");
  });
  it("preserves the same columns when no locked-fields snapshot is supplied", () => {
    expect(mergeAiSuggestion(contents, { renamed_grid: [{ middle_column: "Task only" }] }, structure).renamed_grid)
      .toEqual([{ ...contents.renamed_grid[0], middle_column: "Task only" }]);
  });
  it("cannot replace auto-filled scalar values or explicitly locked fields", () => {
    const merged = mergeAiSuggestion(contents, { auto_title: "Invented title", fixed_note: "Invented note", authored_note: "New note" }, structure);
    expect(merged).toEqual({ ...contents, authored_note: "New note" });
  });
  it("fully managed rows do not become writable just because a snapshot is missing", () => {
    const fixedStructure = { ...structure, loops: [{ name: "fixed_grid", fields: [{ name: "percent", locked: true, valueSource: "grading" as const }] }] };
    expect(mergeAiSuggestion({ fixed_grid: [{ percent: "50%" }] }, { fixed_grid: [{ percent: "90%" }] }, fixedStructure).fixed_grid).toEqual([{ percent: "50%" }]);
  });
});
