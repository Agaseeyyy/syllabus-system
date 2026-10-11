import { describe, expect, it } from "vitest";

import {
  buildTemplateDocumentSections,
  groupManagedSignatoryVariables,
} from "@/modules/templates/utils/template-document-sections";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

describe("buildTemplateDocumentSections field behavior counts", () => {
  it("distinguishes automatic sources, list choices, fixed text, and editable fields", () => {
    const structure = {
      variables: [
        { name: "grading_formula", valueSource: "grading", locked: true, source: { sectionTitle: "VIII. Grading System" } },
        { name: "template_note", valueSource: "template", locked: true, source: { sectionTitle: "VIII. Grading System" } },
        { name: "fixed_note", locked: true, source: { sectionTitle: "VIII. Grading System" } },
        { name: "instructor_note", valueSource: "user", locked: false, source: { sectionTitle: "VIII. Grading System" } },
        { name: "editable_note", locked: false, source: { sectionTitle: "VIII. Grading System" } },
        { name: "sdg_focus", valueSource: "choice", locked: false, source: { sectionTitle: "VIII. Grading System" } },
      ],
      loops: [
        {
          name: "grading_system",
          valueSource: "grading",
          source: { tableBlockId: "tbl_1", sectionTitle: "VIII. Grading System" },
          fields: [
            { name: "criteria", valueSource: "grading", locked: true },
            { name: "percentage", valueSource: "grading", locked: true },
          ],
        },
      ],
    } as unknown as TemplateStructure;

    const section = buildTemplateDocumentSections(structure, {}).find(
      (item) => item.title === "VIII. Grading System",
    );

    expect(section).toMatchObject({
      totalCount: 8,
      lockedCount: 5,
      autoFilledCount: 3,
      listChoiceCount: 1,
      fixedCount: 2,
      editableCount: 2,
    });
  });

  it("groups program-managed signer names and designations as one template slot", () => {
    const variables = [
      { name: "dean_designation", binding: "dean_designation", valueSource: "program", locked: true, source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 2, paragraphIndex: 1, sectionTitle: "Signatures" } },
      { name: "approved_by", label: "Approved By", binding: "dean_name", valueSource: "program", locked: true, source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 2, paragraphIndex: 0, sectionTitle: "Signatures" } },
      { name: "program_chair_designation", binding: "program_chair_designation", valueSource: "program", locked: true, source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 1, paragraphIndex: 1, sectionTitle: "Signatures" } },
      { name: "reviewed_by", label: "Reviewed By", binding: "program_chair_name", valueSource: "program", locked: true, source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 1, paragraphIndex: 0, sectionTitle: "Signatures" } },
      { name: "prepared_by", label: "Prepared By", binding: "sign_off", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 0, sectionTitle: "Signatures" } },
    ] as unknown as TemplateStructure["variables"];
    const structure = { variables, loops: [] } as unknown as TemplateStructure;
    const section = buildTemplateDocumentSections(structure, {}).find((item) => item.title === "Signatures");
    const groups = groupManagedSignatoryVariables(variables);

    expect(groups).toHaveLength(3);
    expect(groups.find((group) => group.variable.name === "approved_by")?.designation?.name).toBe("dean_designation");
    expect(groups.find((group) => group.variable.name === "reviewed_by")?.designation?.name).toBe("program_chair_designation");
    expect(section).toMatchObject({ totalCount: 3, autoFilledCount: 2, editableCount: 1 });
  });

});
