import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";

import { useStructureConfigPanel } from "@/modules/templates/hooks/use-structure-config-panel";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

const structureA = {
  variables: [{ name: "v1" }],
  loops: [{ name: "week", fields: [{ name: "day" }] }],
} as unknown as TemplateStructure;

const structureRenamed = {
  variables: [{ name: "v9" }],
  loops: [],
} as unknown as TemplateStructure;

const lockedFieldsA = { v1: "hello" } as unknown as LockedFieldsState;
const lockedFieldsB = { other: "changed" } as unknown as LockedFieldsState;

function setup(props?: {
  initialStructure?: TemplateStructure;
  initialLockedFields?: LockedFieldsState;
  initialDefaultFields?: LockedFieldsState;
}) {
  const initial = {
    initialStructure: structureA,
    initialLockedFields: lockedFieldsA,
    initialDefaultFields: {} as LockedFieldsState,
    ...props,
  };
  return renderHook((p) => useStructureConfigPanel(p), { initialProps: initial });
}

describe("useStructureConfigPanel", () => {
  it("changes only the selected reference purpose and leaves saved props untouched", () => {
    const initialStructure = { variables: [
      { name: "additional", resourceContent: "references", locked: false },
      { name: "other", resourceContent: "references", locked: false },
    ], loops: [] } as TemplateStructure;
    const { result } = setup({ initialStructure });
    act(() => result.current.setReferencePurpose("additional", "additional"));
    expect(result.current.structure.variables.map(variable => variable.referencePurpose)).toEqual(["additional", undefined]);
    expect(initialStructure.variables[0].referencePurpose).toBeUndefined();
    act(() => result.current.setReferencePurpose("additional", "bibliography"));
    expect(result.current.structure.variables[0].referencePurpose).toBe("bibliography");
  });
  it("updates outcome ownership immediately when a column role changes", () => {
    const { result } = setup({ initialStructure: {
      variables: [], loops: [{ name: "matrix", fields: [{ name: "renamed_column",
        binding: "program_outcomes", valueSource: "program", locked: false,
        semantic: { id: "column-id", role: "program_outcome", confirmed: true } }],
      semantic: { id: "table-id", role: "curriculum_matrix", confirmed: true } }],
    } as TemplateStructure });
    act(() => result.current.setSemanticRole("column-id", "program_educational_objective"));
    expect(result.current.structure.loops[0].fields[0]).toMatchObject({
      binding: "user_input", valueSource: "template", locked: true,
      semantic: { id: "column-id", role: "program_educational_objective", confirmed: true },
    });
    act(() => result.current.setSemanticRole("column-id", "course_outcome"));
    expect(result.current.structure.loops[0].fields[0]).toMatchObject({
      binding: "course_outcomes", valueSource: "user", locked: false,
      semantic: { id: "column-id", role: "course_outcome", confirmed: true },
    });
  });
  it("initializes state from the props it is given", () => {
    const { result } = setup();
    expect(result.current.structure.variables.map((v) => v.name)).toEqual(["v1"]);
    expect(result.current.lockedFields.v1).toBe("hello");
  });

  it("keeps local edits when the structure prop is re-passed with identical content", () => {
    const { result, rerender } = setup();
    act(() => result.current.toggleVariableLock("v1", true));
    expect(
      (result.current.structure.variables[0] as { locked?: boolean }).locked,
    ).toBe(true);

    rerender({
      initialStructure: structuredClone(structureA),
      initialLockedFields: lockedFieldsA,
      initialDefaultFields: {},
    });
    expect(
      (result.current.structure.variables[0] as { locked?: boolean }).locked,
    ).toBe(true);
  });

  it("replaces local structure when the structure prop content changes", () => {
    const { result, rerender } = setup();
    act(() => result.current.toggleVariableLock("v1", true));

    rerender({
      initialStructure: structureRenamed,
      initialLockedFields: lockedFieldsA,
      initialDefaultFields: {},
    });
    expect(result.current.structure.variables.map((v) => v.name)).toEqual(["v9"]);
  });

  it("replaces lockedFields only when the lockedFields prop content changes", () => {
    const { result, rerender } = setup();

    rerender({
      initialStructure: structureA,
      initialLockedFields: lockedFieldsA,
      initialDefaultFields: {},
    });
    expect(result.current.lockedFields).toEqual({ v1: "hello" });

    rerender({
      initialStructure: structureA,
      initialLockedFields: lockedFieldsB,
      initialDefaultFields: {},
    });
    expect(result.current.lockedFields).toEqual({ other: "changed" });
  });

  it("falls back to the variables tab when the active loop is removed", () => {
    const { result } = setup();
    expect(result.current.activeTab).toBe("variables");

    act(() => result.current.setActiveTab("week"));
    expect(result.current.activeTab).toBe("week");

    act(() => result.current.removeLoop("week"));
    expect(result.current.activeTab).toBe("variables");
  });
});
