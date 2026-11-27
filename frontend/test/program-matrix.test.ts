import { describe, expect, it } from "vitest";
import { collapseProgramPoCoLoopRows, isProgramPoCoMatrixLoop } from "@/modules/syllabus/utils/program-matrix";
import type { TemplateLoop } from "@/modules/syllabus/types/syllabus";
import { getSectionProgress } from "@/modules/syllabus/utils/syllabus-sections";
import { getRowCompletedCount } from "@/modules/syllabus/utils/syllabus-section";
import type { EditableLoopSection } from "@/modules/syllabus/types/editor";

describe("semantic programPlan matrices", () => {
  const loop: TemplateLoop = {
    name: "arbitrary_table", semantic: { id: "matrix", role: "program_matrix", confirmed: true },
    fields: [{ name: "fixed" }, { name: "institutional" }, { name: "selected" }, { name: "authored" }],
  };

  it("preserves all columns when folding a matrix with renamed fields", () => {
    expect(collapseProgramPoCoLoopRows(loop, [
      { fixed: "Core", institutional: "ILO", selected: "PO1", authored: "CO1" },
      { fixed: "Core", institutional: "ILO", selected: "PO2", authored: "CO2" },
    ])).toEqual([{ fixed: "Core", institutional: "ILO", selected: "PO1\n\nPO2", authored: "CO1\n\nCO2" }]);
  });

  it("does not infer a matrix from names or collapse protected row-based tables", () => {
    expect(isProgramPoCoMatrixLoop({ name: "programPlan_framework", fields: [{ name: "po" }, { name: "ilo" }] })).toBe(false);
    const rows = [{ selected: "PO1" }, { selected: "PO2" }];
    expect(collapseProgramPoCoLoopRows({ ...loop, protectedColIndices: [0, 2] }, rows)).toBe(rows);
  });

  it("uses saved stacked geometry when the table has the alignment role", () => {
    const mapped: TemplateLoop = { ...loop, outcomeLayout: "stacked_cell", semantic: { id: "same", role: "alignment", confirmed: true } };
    expect(collapseProgramPoCoLoopRows(mapped, [{ selected: "First" }, { selected: "Second" }])[0].selected).toBe("First\n\nSecond");
  });

  it("counts source-merged period continuations as complete without repeated labels", () => {
    const section: EditableLoopSection = { id: "requirements", label: "Requirements", kind: "loop",
      requirementPeriodContinuations: [false, true], fields: [
        { name: "period", binding: "requirement_period" },
        { name: "task", binding: "requirement_tasks" },
      ] };
    const rows = [{ period: "Midterm", task: "Project" }, { period: "", task: "Deliverables" }];
    expect(getSectionProgress(section, { requirements: rows })).toEqual({ completed: 4, total: 4, status: "done" });
    expect(getRowCompletedCount(section, rows[1], undefined, 1)).toBe(2);
    expect(getSectionProgress({ ...section, requirementPeriodContinuations: undefined }, { requirements: rows }).status).toBe("active");
  });
});
