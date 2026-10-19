import { expect, it } from "vitest";
import { classificationToStructureWithDefaults } from "@/modules/templates/utils/classification/template-classification";
import { buildClassificationFromStructure, mergeEditedStructureIntoClassification } from "@/modules/templates/utils/classification/classification-transforms";
import type { TemplateClassification } from "@/modules/templates/types/template-classification";

it("keeps source layout and merged period metadata through analysis, configuration and save", () => {
  const classification = { variables: [], lockedFields: [], loops: [
    { name: "opaque_matrix", reason: "One collection cell", source: { tableBlockId: "tbl_1", templateRowIndex: 2 }, outcomeLayout: "stacked_cell", fields: [{ name: "outcomes", binding: "program_outcomes" }] },
    { name: "opaque_requirements", reason: "Shared period cell", source: { tableBlockId: "tbl_2", templateRowIndex: 1 }, requirementPeriodContinuations: [false, true, true], fields: [{ name: "period", binding: "requirement_period" }] },
  ] } satisfies TemplateClassification;
  const { structure } = classificationToStructureWithDefaults(classification, null);
  expect(structure.loops[0].outcomeLayout).toBe("stacked_cell");
  expect(structure.loops[1].requirementPeriodContinuations).toEqual([false, true, true]);
  for (const result of [buildClassificationFromStructure(structure, {}),
    mergeEditedStructureIntoClassification({ variables: [], loops: [] }, structure, {}),
    mergeEditedStructureIntoClassification(classification, structure, {})]) {
    expect(result.loops[0].outcomeLayout).toBe("stacked_cell");
    expect(result.loops[1].requirementPeriodContinuations).toEqual([false, true, true]);
  }
});

it("preserves tools, bibliography and mixed resource scope through configuration saves", () => {
  const classification = { variables: ["tools", "references", "mixed"].map((resourceContent, index) => ({
    name: `opaque_${index}`, resourceContent: resourceContent as "tools" | "references" | "mixed", locked: false,
    source: { blockId: `p_${index}` }, reason: "Source region ownership",
  })), loops: [], lockedFields: [] } satisfies TemplateClassification;
  const { structure } = classificationToStructureWithDefaults(classification, null);
  expect(structure.variables.map(field => field.resourceContent)).toEqual(["tools", "references", "mixed"]);
  expect(mergeEditedStructureIntoClassification(classification, structure, {}).variables.map(field => field.resourceContent)).toEqual(["tools", "references", "mixed"]);
  expect(buildClassificationFromStructure(structure, {}).variables.map(field => field.resourceContent)).toEqual(["tools", "references", "mixed"]);
});
