"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { analyzeTemplateStructure } = require("../src/modules/templates/analysis/structure-classifier");
const { SYSTEM_PROMPT } = require("../src/modules/templates/analysis/prompt");
const { collapsePreparedSignatoryFields } = require("../src/modules/templates/structure/field-helpers");
const { generateTaggedStructure } = require("../src/modules/templates/template-compile.service");

const TABLE_ID = "tbl_12";
const STRUCTURE = {
  sections: [
    {
      blockId: TABLE_ID,
      type: "table",
      rows: 1,
      cols: 3,
      position: 88,
      bodyIndex: 88,
      fullRows: [[
        "Instructor Name\nInstructor Title",
        "Program Chair Name\nProgram Chair, BSIT",
        "Dean Name\nOIC Dean, CCS",
      ]],
      cellParagraphs: [[
        [{ paragraphIndex: 0, text: "Instructor Name" }, { paragraphIndex: 1, text: "Instructor Title" }],
        [{ paragraphIndex: 0, text: "Program Chair Name" }, { paragraphIndex: 1, text: "Program Chair, BSIT" }],
        [{ paragraphIndex: 0, text: "Dean Name" }, { paragraphIndex: 1, text: "OIC Dean, CCS" }],
      ]],
    },
  ],
};

const PREVIOUS_STRUCTURE = {
  variables: [
    {
      name: "reviewed_by",
      label: "Reviewed By",
      binding: "sign_off",
      source: { blockId: "stbl_5", rowIndex: 13, cellIndex: 1, sectionTitle: "Signatures" },
    },
    {
      name: "approved_by",
      label: "Approved By",
      binding: "sign_off",
      source: { blockId: "stbl_5", rowIndex: 13, cellIndex: 2, sectionTitle: "Signatures" },
    },
  ],
};

function field(name, label, binding, cellIndex, paragraphIndex, blockId = TABLE_ID) {
  return {
    name,
    label,
    binding,
    sectionTitle: "Signatures",
    source: { blockId, rowIndex: 0, cellIndex, paragraphIndex, sectionTitle: "Signatures" },
  };
}

test("signature analysis reuses saved slot names for role-managed signatories", async () => {
  const formFields = [
    field("prepared_by", "Prepared By", "sign_off", 0, undefined),
    field("reviewed_by", "Reviewed By", "sign_off", 1, undefined, "stbl_5"),
    field("approved_by", "Approved By", "sign_off", 2, undefined, "stbl_5"),
    field("program_chair_name", "Program Chair Name", "program_chair_name", 1, 0),
    field("program_chair_designation", "Program Chair Designation", "program_chair_designation", 1, 1),
    field("dean_name", "Dean Name", "dean_name", 2, 0),
    field("dean_designation", "Dean Designation", "dean_designation", 2, 1),
  ];

  const result = await analyzeTemplateStructure(STRUCTURE, {
    previousStructure: PREVIOUS_STRUCTURE,
    generateText: async ({ system }) => ({
      text: JSON.stringify(system === SYSTEM_PROMPT
        ? { variables: [], loops: [], lockedFields: [], replaceableRegions: [] }
        : { variables: formFields }),
    }),
  });

  const byName = new Map(result.variables.map((variable) => [variable.name, variable]));
  assert.equal(byName.get("reviewed_by").binding, "program_chair_name");
  assert.equal(byName.get("reviewed_by").label, "Reviewed By");
  assert.deepEqual(byName.get("reviewed_by").source, {
    blockId: TABLE_ID,
    rowIndex: 0,
    cellIndex: 1,
    paragraphIndex: 0,
    sectionTitle: "Signatures",
  });
  assert.equal(byName.get("approved_by").binding, "dean_name");
  assert.equal(byName.get("approved_by").label, "Approved By");
  assert.equal(byName.get("approved_by").source.paragraphIndex, 0);
  assert.equal(byName.has("program_chair_name"), false);
  assert.equal(byName.has("dean_name"), false);
  assert.ok(byName.has("program_chair_designation"));
  assert.ok(byName.has("dean_designation"));
  assert.equal(byName.get("prepared_by").binding, "sign_off");
});

test("signature analysis uses template captions and keeps Prepared as one whole-cell field", async () => {
  const captionRowIndex = 13;
  const signatureStructure = {
    sections: [
      {
        blockId: "stbl_5",
        type: "table",
        rows: 14,
        cols: 3,
        position: 72,
        fullRows: [
          ...Array.from({ length: captionRowIndex }, () => ["Course requirement", "", ""]),
          ["Prepared:", "Reviewed:", "Approved:"],
        ],
      },
      {
        blockId: "tbl_12",
        type: "table",
        rows: 1,
        cols: 3,
        position: 88,
        fullRows: [[
          "ICHELLE F. BALUIS, DIT\nAssistant Professor III\n\n\nFREDDIE B. PRIANES, MIT\nInstructor I",
          "FREDDIE B. PRIANES, MIT\nProgram Chair, BSIT",
          "ROSEL O. ONESA, PhD.\nOIC Dean, CCS",
        ]],
        cellParagraphs: [[
          [
            { paragraphIndex: 0, text: "ICHELLE F. BALUIS, DIT" },
            { paragraphIndex: 1, text: "Assistant Professor III" },
            { paragraphIndex: 2, text: "" },
            { paragraphIndex: 3, text: "" },
            { paragraphIndex: 4, text: "FREDDIE B. PRIANES, MIT" },
            { paragraphIndex: 5, text: "Instructor I" },
          ],
          [{ paragraphIndex: 0, text: "FREDDIE B. PRIANES, MIT" }, { paragraphIndex: 1, text: "Program Chair, BSIT" }],
          [{ paragraphIndex: 0, text: "ROSEL O. ONESA, PhD." }, { paragraphIndex: 1, text: "OIC Dean, CCS" }],
        ]],
      },
    ],
  };
  const formFields = [
    field("prepared_caption", "Prepared", "sign_off", 0, undefined, "stbl_5"),
    field("reviewed_caption", "Reviewed", "sign_off", 1, undefined, "stbl_5"),
    field("approved_caption", "Approved", "sign_off", 2, undefined, "stbl_5"),
    field("sign_off", "Sign Off", "sign_off", 0, 0),
    field("prepared_title", "Assistant Professor III", "sign_off", 0, 1),
    field("prepared_second_name", "Freddie Prianes", "sign_off", 0, 4),
    field("prepared_second_title", "Instructor I", "sign_off", 0, 5),
    field("program_chair_name", "Program Chair Name", "program_chair_name", 1, 0),
    field("program_chair_designation", "Program Chair Designation", "program_chair_designation", 1, 1),
    field("dean_name", "Dean Name", "dean_name", 2, 0),
    field("dean_designation", "Dean Designation", "dean_designation", 2, 1),
  ];
  for (const captionField of formFields.slice(0, 3)) {
    captionField.source.rowIndex = captionRowIndex;
  }

  const result = await analyzeTemplateStructure(signatureStructure, {
    previousStructure: {
      variables: [
        { name: "reviewed_by", label: "Reviewed By", binding: "sign_off", source: { cellIndex: 1, sectionTitle: "Signatures" } },
        { name: "approved_by", label: "Approved By", binding: "sign_off", source: { cellIndex: 2, sectionTitle: "Signatures" } },
      ],
    },
    generateText: async ({ system }) => ({
      text: JSON.stringify(system === SYSTEM_PROMPT
        ? { variables: [], loops: [], lockedFields: [], replaceableRegions: [] }
        : { variables: formFields }),
    }),
  });

  const byName = new Map(result.variables.map((variable) => [variable.name, variable]));
  assert.equal(byName.get("prepared_by").label, "Prepared:");
  assert.equal(byName.get("prepared_by").binding, "sign_off");
  assert.equal(byName.get("prepared_by").source.paragraphIndex, undefined);
  for (const name of ["prepared_title", "prepared_second_name", "prepared_second_title"]) {
    assert.equal(byName.has(name), false);
  }
  assert.equal(byName.get("reviewed_by").label, "Reviewed:");
  assert.equal(byName.get("reviewed_by").binding, "program_chair_name");
  assert.equal(byName.get("approved_by").label, "Approved:");
  assert.equal(byName.get("approved_by").binding, "dean_name");
  assert.equal(byName.has("prepared_caption"), false);
  assert.equal(byName.has("reviewed_caption"), false);
  assert.equal(byName.has("approved_caption"), false);
  assert.equal(byName.has("program_chair_name"), false);
  assert.equal(byName.has("dean_name"), false);
  assert.equal(byName.has("program_chair_designation"), false);
  assert.equal(byName.has("dean_designation"), false);
  assert.equal(byName.get("reviewed_by").source.combinedSignatory, true);
  assert.equal(byName.get("approved_by").source.combinedSignatory, true);
  assert.equal(byName.get("reviewed_by").source.paragraphIndex, undefined);
  assert.equal(byName.get("approved_by").source.paragraphIndex, undefined);
});

test("legacy Prepared anchors collapse to one field and merge their saved values", () => {
  const normalized = collapsePreparedSignatoryFields({
    variables: [
      { name: "prepared_by", label: "Prepared:", binding: "sign_off", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 0, paragraphIndex: 0 } },
      { name: "prepared_title", label: "Prepared:", binding: "sign_off", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 0, paragraphIndex: 1 } },
      { name: "prepared_second_name", label: "Prepared:", binding: "sign_off", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 0, paragraphIndex: 4 } },
      { name: "reviewed_by", label: "Reviewed:", binding: "sign_off", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 1, paragraphIndex: 0 } },
    ],
    lockedFields: {
      prepared_by: "Faculty name",
      prepared_title: "Assistant Professor",
      prepared_second_name: "Second signer",
      reviewed_by: "Program chair",
    },
  });

  assert.deepEqual(normalized.variables.map((field) => field.name), ["prepared_by", "reviewed_by"]);
  assert.equal(normalized.variables[0].source.paragraphIndex, undefined);
  assert.deepEqual(normalized.lockedFields, {
    prepared_by: "Faculty name\nAssistant Professor\nSecond signer",
    reviewed_by: "Program chair",
  });
  assert.equal(normalized.variables[1].source.paragraphIndex, 0);
});

test("compiled structure keeps one whole-cell slot for legacy Prepared fields", () => {
  const structure = generateTaggedStructure({
    variables: [
      { name: "prepared_by", label: "Prepared:", binding: "sign_off", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 0, paragraphIndex: 0 } },
      { name: "prepared_title", label: "Prepared:", binding: "sign_off", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 0, paragraphIndex: 1 } },
      { name: "reviewed_by", label: "Reviewed:", binding: "sign_off", source: { blockId: "tbl_1", rowIndex: 0, cellIndex: 1, paragraphIndex: 0 } },
    ],
    loops: [],
  });

  assert.deepEqual(structure.variables.map((field) => field.name), ["prepared_by", "reviewed_by"]);
  assert.equal(structure.variables[0].source.paragraphIndex, undefined);
  assert.equal(structure.variables[1].source.paragraphIndex, 0);
});
