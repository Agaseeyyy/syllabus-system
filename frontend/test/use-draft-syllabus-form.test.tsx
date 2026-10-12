import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useDraftSyllabusForm } from "@/modules/syllabus/hooks/use-draft-syllabus-form";
import { getEditableLoopFields, getEditableSections } from "@/modules/syllabus/utils/syllabus-sections";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

const initial: SyllabusDraft = {
  id: "draft", status: "DRAFT", academicYear: "2026", semester: "1st Semester",
  yearLevel: 1, course: { courseCode: "CS101", title: "Computing" },
  selectedProgramOutcomes: [], standardsRevision: "revision-1",
  standardsSnapshot: { rowIdentities: { outcomes: ["a", "b"] } },
  contents: {
    notes: "Saved notes", chair: "Chair 1",
    outcomes: [{ outcome: "A", authored: "A saved" }, { outcome: "B", authored: "B saved" }],
    activities: [{ text: "Saved activity" }],
  },
  template: {
    id: "template",
    structure: {
      variables: [{ name: "notes" }, { name: "chair", valueSource: "program" }],
      loops: [
        { name: "outcomes", valueSource: "program", fields: [
          { name: "outcome", valueSource: "program" }, { name: "authored", valueSource: "user" },
        ] },
        { name: "activities", fields: [{ name: "text" }] },
      ],
    },
  },
};

describe("useDraftSyllabusForm standards refresh", () => {
  it.each([false, true])("retains dirty topic SDGs through repeated refreshes (reordered: %s)", (reordered) => {
    const rows = [
      { _rowId: "topic-a", _sdgIds: "[]", content: "A saved" },
      { _rowId: "topic-b", _sdgIds: "[]", content: "B saved" },
    ];
    const draft: SyllabusDraft = {
      ...initial, standardsSnapshot: { rowIdentities: {} }, contents: { topics: rows },
      template: { ...initial.template, structure: { variables: [], loops: [{ name: "topics", valueSource: "user",
        semantic: { id: "topic-loop", role: "learning_plan", confirmed: true },
        fields: [{ name: "content", valueSource: "user", semantic: { id: "content", role: "learning_content", confirmed: true } }],
      }] } },
    };
    const { result, rerender } = renderHook(value => {
      const state = useDraftSyllabusForm(value);
      void state.form.formState.isDirty;
      return state;
    }, { initialProps: draft });
    act(() => {
      result.current.form.register("contents.topics.1._sdgIds");
      result.current.form.register("contents.topics.1.content");
      result.current.form.setValue("contents.topics.1._sdgIds", '["SDG4"]', { shouldDirty: true });
      result.current.form.setValue("contents.topics.1.content", "B edited", { shouldDirty: true });
    });
    const refreshed = { ...draft, contents: { topics: reordered ? [...rows].reverse() : rows.map(row => ({ ...row })) } };
    rerender({ ...refreshed, standardsRevision: "revision-2" });
    rerender({ ...refreshed, standardsRevision: "revision-3", contents: { topics: refreshed.contents.topics.map(row => ({ ...row })) } });
    const index = reordered ? 0 : 1;
    expect(result.current.form.getValues(`contents.topics.${index}._rowId`)).toBe("topic-b");
    expect(result.current.form.getValues(`contents.topics.${index}._sdgIds`)).toBe('["SDG4"]');
    expect(result.current.form.getValues(`contents.topics.${index}.content`)).toBe("B edited");
  });

  it("preserves unmarked authored columns in a program loop and keeps them editable", () => {
    const loop = {
      name: "outcomes", valueSource: "program" as const,
      fields: [{ name: "outcome", binding: "program_outcomes" }, { name: "authored" }],
    };
    const draft: SyllabusDraft = {
      ...initial, template: { ...initial.template, structure: { ...initial.template.structure, loops: [loop] } },
    };
    const section = getEditableSections(draft.template.structure).find((item) => item.id === "outcomes");
    expect(section?.kind).toBe("loop");
    if (section?.kind !== "loop") throw new Error("Outcome loop is missing.");
    expect(section.fields.map((field) => [field.name, field.locked])).toEqual([
      ["outcome", true], ["authored", false],
    ]);
    expect(getEditableLoopFields(loop).map((field) => field.name)).toEqual(["authored"]);

    const { result, rerender } = renderHook((value) => {
      const state = useDraftSyllabusForm(value);
      void state.form.formState.isDirty;
      return state;
    }, { initialProps: draft });
    act(() => {
      result.current.form.register("contents.outcomes.1.authored");
      result.current.form.setValue("contents.outcomes.1.authored", "Unmarked edit", { shouldDirty: true });
    });
    const refreshed: SyllabusDraft = {
      ...draft, standardsRevision: "revision-2",
      standardsSnapshot: { rowIdentities: { outcomes: ["b"] } },
      contents: { ...draft.contents, outcomes: [{ outcome: "B updated", authored: "B saved" }] },
    };
    rerender(refreshed);
    rerender({ ...refreshed, standardsRevision: "revision-3", contents: { ...refreshed.contents } });
    expect(result.current.form.getValues("contents.outcomes.0.authored")).toBe("Unmarked edit");
    expect(result.current.form.getFieldState("contents.outcomes.0.authored").isDirty).toBe(true);
    expect(result.current.form.getValues("contents.outcomes.0.outcome")).toBe("B updated");
  });

  it.each([
    { label: "removal", ids: ["b"], rows: [{ outcome: "B updated", authored: "B saved" }] },
    { label: "reordering", ids: ["b", "a"], rows: [
      { outcome: "B updated", authored: "B saved" }, { outcome: "A updated", authored: "A saved" },
    ] },
  ])("retains authored edits through two refreshes after $label", ({ ids, rows }) => {
    const { result, rerender } = renderHook((draft) => {
      const value = useDraftSyllabusForm(draft);
      // Subscribe to the same state used by the draft's save controls.
      void value.form.formState.isDirty;
      return value;
    }, { initialProps: initial });

    act(() => {
      result.current.form.register("contents.outcomes.0.authored");
      result.current.form.register("contents.outcomes.1.authored");
      result.current.form.register("contents.notes");
      result.current.form.register("contents.activities.0.text");
      result.current.form.setValue("contents.outcomes.1.authored", "B edited", { shouldDirty: true });
      result.current.form.setValue("contents.notes", "Edited notes", { shouldDirty: true });
      result.current.form.setValue("contents.activities.0.text", "Edited activity", { shouldDirty: true });
    });

    const refreshed: SyllabusDraft = {
      ...initial, standardsRevision: "revision-2",
      standardsSnapshot: { rowIdentities: { outcomes: ids } },
      contents: { ...initial.contents, chair: "Chair 2", outcomes: rows },
    };
    rerender(refreshed);
    expect(result.current.form.getValues("contents.outcomes.0.authored")).toBe("B edited");
    expect(result.current.form.getFieldState("contents.outcomes.0.authored").isDirty).toBe(true);

    rerender({
      ...refreshed, standardsRevision: "revision-3",
      contents: { ...refreshed.contents, chair: "Chair 3", outcomes: rows.map((row) => ({ ...row, outcome: `${row.outcome} again` })) },
    });
    expect(result.current.form.getValues("contents.outcomes.0.authored")).toBe("B edited");
    expect(result.current.form.getValues("contents.outcomes.0.outcome")).toBe("B updated again");
    expect(result.current.form.getValues("contents.notes")).toBe("Edited notes");
    expect(result.current.form.getValues("contents.activities.0.text")).toBe("Edited activity");
    expect(result.current.form.getValues("contents.chair")).toBe("Chair 3");
  });

  it("keeps a clean form clean when only managed values change", () => {
    const { result, rerender } = renderHook((draft) => {
      const value = useDraftSyllabusForm(draft);
      void value.form.formState.isDirty;
      return value;
    }, { initialProps: initial });
    rerender({
      ...initial, standardsRevision: "revision-2",
      contents: { ...initial.contents, outcomes: [{ outcome: "A updated", authored: "A saved" }, { outcome: "B updated", authored: "B saved" }] },
    });
    expect(result.current.form.formState.isDirty).toBe(false);
  });
});
