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
