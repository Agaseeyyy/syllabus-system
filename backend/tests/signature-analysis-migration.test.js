"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { analyzeTemplateStructure } = require("../src/modules/templates/analysis/structure-classifier");
const { SYSTEM_PROMPT } = require("../src/modules/templates/analysis/prompt");
const {
  collapsePreparedSignatoryFields,
  consolidatePreparedSignatoryFields,
} = require("../src/modules/templates/structure/field-helpers");
const { generateTaggedStructure } = require("../src/modules/templates/template-compile.service");

const TABLE_ID = "tbl_12";

test("analysis retains the canonical Prepared cell when the model also maps its continuation paragraphs", async () => {
  const semantic = { sections: [{ blockId: TABLE_ID, type: "table", rows: 1, cols: 3, position: 10,
    sectionTitle: "Signatures",
    fullRows: [["First Faculty\nInstructor\nSecond Faculty\nProfessor", "Chair Name\nProgram Chair", "Dean Name\nDean"]],
    cellParagraphs: [[[
      { paragraphIndex: 0, text: "First Faculty" }, { paragraphIndex: 1, text: "Instructor" },
      { paragraphIndex: 2, text: "Second Faculty" }, { paragraphIndex: 3, text: "Professor" },
    ], [{ paragraphIndex: 0, text: "Chair Name" }], [{ paragraphIndex: 0, text: "Dean Name" }]]] }] };
  const variables = [
    ...[undefined, 1, 2, 3].map((paragraphIndex, index) => ({
      name: index === 0 ? "prepared_by" : `prepared_by_${index + 1}`,
      label: index === 0 ? "Prepared By" : `Faculty continuation ${index}`,
      binding: "sign_off", sectionTitle: "Signatures",
      source: { blockId: TABLE_ID, rowIndex: 0, cellIndex: 0, paragraphIndex, signatoryRole: "prepared" },
    })),
    { name: "chair", binding: "program_chair_name", source: { blockId: TABLE_ID, rowIndex: 0, cellIndex: 1 } },
    { name: "dean", binding: "dean_name", source: { blockId: TABLE_ID, rowIndex: 0, cellIndex: 2 } },
  ];
  const result = await analyzeTemplateStructure(semantic, { generateText: async ({ system }) => ({
    text: JSON.stringify(system === SYSTEM_PROMPT
      ? { variables: [], loops: [], lockedFields: [], replaceableRegions: [] } : { variables }),
  }) });
  assert.deepEqual(result.variables.map(field => field.name), ["prepared_by", "chair", "dean"]);
  assert.equal(result.variables[0].source.paragraphIndex, undefined);
  assert.equal(result.variables[0].source.cellIndex, 0);
});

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

test("template analysis gives each model request an independent deadline", async () => {
  const signals = [];
  await analyzeTemplateStructure(STRUCTURE, {
    generateText: async ({ system, abortSignal }) => {
      signals.push(abortSignal);
      return { text: JSON.stringify(system === SYSTEM_PROMPT
        ? { variables: [], loops: [], lockedFields: [], replaceableRegions: [] }
        : { variables: [field("prepared_by", "Prepared By", "sign_off", 0, undefined)] }) };
    },
  });
  assert.ok(signals.length >= 2);
  assert.equal(new Set(signals).size, signals.length);
  assert.ok(signals.every(signal => signal instanceof AbortSignal && !signal.aborted));
});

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

test("plain-paragraph preparer positions are cleared into one blank prepared field", () => {
  const prepared = {
    name: "prepared_by", label: "Prepared:", binding: "sign_off", valueSource: "user",
    locked: true, value: "IAN BENITEZ", exampleContent: "IAN BENITEZ\\nInstructor",
    source: { blockId: "tbl_12", rowIndex: 1, cellIndex: 0, sectionTitle: "Classroom Policies" },
  };
  const record = {
    variables: [
      prepared,
      { name: "reviewed_by", binding: "program_chair_name", source: { blockId: "tbl_12", rowIndex: 1, cellIndex: 1 } },
      { name: "approved_by", binding: "dean_name", source: { blockId: "tbl_12", rowIndex: 1, cellIndex: 2 } },
      { name: "instructor_name", label: "Faculty member", binding: "sign_off", source: { blockId: "p_298", signatoryRole: "prepared" } },
      { name: "instructor_designation", label: "Academic rank", binding: "sign_off", source: { blockId: "p_299", signatoryRole: "prepared" } },
      { name: "additional_instructor_name", label: "Next signer", binding: "sign_off", source: { blockId: "p_300", signatoryRole: "prepared" } },
      { name: "additional_instructor_designation", label: "Role text", binding: "sign_off", source: { blockId: "p_301", signatoryRole: "prepared" } },
      { name: "classroom_policies", label: "Classroom Policies", binding: "user_input", source: { blockId: "p_302" } },
    ],
    lockedFields: {
      prepared_by: "Old author",
      instructor_name: "Old author",
      additional_instructor_name: "Old co-instructor",
      classroom_policies: "Keep policy text",
    },
  };
  const semanticStructure = {
    sections: [
      { blockId: "tbl_12", type: "table", bodyIndex: 90 },
      { blockId: "p_298", type: "paragraph", bodyIndex: 104 },
      { blockId: "p_299", type: "paragraph", bodyIndex: 105 },
      { blockId: "p_300", type: "paragraph", bodyIndex: 109 },
      { blockId: "p_301", type: "paragraph", bodyIndex: 110 },
      { blockId: "p_302", type: "paragraph", bodyIndex: 111 },
    ],
  };

  consolidatePreparedSignatoryFields(record, semanticStructure);

  assert.deepEqual(record.variables.map((field) => field.name), ["prepared_by", "reviewed_by", "approved_by", "classroom_policies"]);
  assert.equal(prepared.label, "Prepared By");
  assert.equal(prepared.valueSource, "user");
  assert.equal(prepared.locked, false);
  assert.equal(prepared.required, false);
  assert.equal(prepared.richText, true);
  assert.equal(Object.hasOwn(prepared, "value"), false);
  assert.equal(Object.hasOwn(prepared, "exampleContent"), false);
  assert.deepEqual(record.removeBodyIndices, [104, 105, 109, 110]);
  assert.deepEqual(record.lockedFields, { classroom_policies: "Keep policy text" });
});

test("Prepared continuation table cells become cleanup metadata while other signers stay managed", () => {
  const continuation = { blockId: "stbl_2", rowIndex: 2, cellIndex: 0, bodyIndex: 102, tabularNumberingOffset: 0 };
  const record = {
    variables: [
      { name: "prepared_by", label: "Prepared", binding: "sign_off", value: "OLD AUTHOR", source: { blockId: "stbl_2", rowIndex: 1, cellIndex: 0, bodyIndex: 101 } },
      { name: "instructor_designation", label: "Prepared", binding: "sign_off", source: { ...continuation, signatoryRole: "prepared" } },
      { name: "reviewed_by", label: "Reviewed", binding: "program_chair_name", source: { blockId: "stbl_2", rowIndex: 1, cellIndex: 1, bodyIndex: 101 } },
      { name: "approved_by", label: "Approved", binding: "dean_name", source: { blockId: "stbl_2", rowIndex: 1, cellIndex: 2, bodyIndex: 101 } },
      { name: "extra_preparer", label: "Signer", binding: "sign_off", source: { blockId: "p_extra", signatoryRole: "prepared" } },
      { name: "classroom_policies", label: "Policies", binding: "user_input", source: { blockId: "p_policy" } },
    ],
    lockedFields: { prepared_by: "OLD AUTHOR", instructor_designation: "Instructor", classroom_policies: "Keep policy" },
  };
  const semanticStructure = { sections: [
    { blockId: "stbl_2", type: "table", bodyIndex: 99 },
    { blockId: "p_extra", type: "paragraph", bodyIndex: 106 },
    { blockId: "p_policy", type: "paragraph", bodyIndex: 110 },
  ] };

  consolidatePreparedSignatoryFields(record, semanticStructure);

  assert.deepEqual(record.variables.map((field) => field.name), ["prepared_by", "reviewed_by", "approved_by", "classroom_policies"]);
  assert.deepEqual(record.variables[0].source.preparedContinuationSources, [continuation]);
  assert.equal(Object.hasOwn(record.variables[0], "value"), false);
  assert.deepEqual(record.removeBodyIndices, [106]);
  assert.deepEqual(record.lockedFields, { classroom_policies: "Keep policy" });
});

test("plain-paragraph preparer consolidation uses explicit role metadata, not names or labels", () => {
  const record = {
    variables: [
      { name: "prepared_by", label: "Prepared By", binding: "sign_off", source: { blockId: "tbl_12", rowIndex: 1, cellIndex: 0 } },
      { name: "attendance_policy", label: "Instructor Attendance Policy", binding: "sign_off", source: { blockId: "p_7" } },
    ],
  };
  consolidatePreparedSignatoryFields(record, { sections: [
    { blockId: "tbl_12", type: "table", bodyIndex: 10 },
    { blockId: "p_7", type: "paragraph", bodyIndex: 20 },
  ] });
  assert.deepEqual(record.variables.map((field) => field.name), ["prepared_by", "attendance_policy"]);
  assert.deepEqual(record.removeBodyIndices, []);
});

test("paragraph-only signatures promote one exact preparer anchor and preserve its caption", () => {
  const prepared = {
    name: "source_person", label: "Faculty member", binding: "sign_off", valueSource: "user",
    locked: true, value: "OLD NAME", exampleContent: "OLD NAME\nInstructor",
    source: { blockId: "p_preparer_name", signatoryRole: "prepared" },
  };
  const record = {
    variables: [
      prepared,
      { name: "classroom_policies", label: "Classroom Policies", binding: "user_input", source: { blockId: "p_policy" } },
    ],
    lockedFields: { source_person: "OLD NAME", classroom_policies: "Keep policy" },
  };
  const semanticStructure = { sections: [
    { blockId: "p_caption", type: "paragraph", bodyIndex: 9, fullText: "Prepared By" },
    { blockId: "p_preparer_name", type: "paragraph", bodyIndex: 10 },
    { blockId: "p_policy", type: "paragraph", bodyIndex: 11 },
  ] };

  consolidatePreparedSignatoryFields(record, semanticStructure);

  assert.deepEqual(record.variables.map((field) => field.name), ["prepared_by", "classroom_policies"]);
  assert.equal(prepared.source.blockId, "p_preparer_name");
  assert.equal(prepared.source.sectionTitle, "Signatures");
  assert.equal(prepared.label, "Prepared By");
  assert.equal(prepared.richText, true);
  assert.equal(prepared.locked, false);
  assert.equal(Object.hasOwn(prepared, "value"), false);
  assert.deepEqual(record.removeBodyIndices, []);
  assert.deepEqual(record.lockedFields, { classroom_policies: "Keep policy" });
  assert.equal(semanticStructure.sections[0].fullText, "Prepared By");
});

test("paragraph-only multiple preparers share one blank field and remove only their exact extra anchors", () => {
  const record = {
    variables: [
      { name: "source_name_a", label: "Different caption A", binding: "sign_off", source: { blockId: "p_a", signatoryRole: "prepared" } },
      { name: "source_title_a", label: "Different caption B", binding: "sign_off", source: { blockId: "p_b", signatoryRole: "prepared" } },
      { name: "source_name_b", label: "Different caption C", binding: "sign_off", source: { blockId: "p_c", signatoryRole: "prepared" } },
      { name: "source_title_b", label: "Different caption D", binding: "sign_off", source: { blockId: "p_d", signatoryRole: "prepared" } },
      { name: "classroom_policies", label: "Policies", binding: "user_input", source: { blockId: "p_policy" } },
    ],
  };
  const semanticStructure = { sections: [
    { blockId: "p_caption", type: "paragraph", bodyIndex: 9, fullText: "Prepared By" },
    { blockId: "p_a", type: "paragraph", bodyIndex: 10 },
    { blockId: "p_b", type: "paragraph", bodyIndex: 11 },
    { blockId: "p_c", type: "paragraph", bodyIndex: 14 },
    { blockId: "p_d", type: "paragraph", bodyIndex: 15 },
    { blockId: "p_policy", type: "paragraph", bodyIndex: 16 },
  ] };

  consolidatePreparedSignatoryFields(record, semanticStructure);

  assert.deepEqual(record.variables.map((field) => field.name), ["prepared_by", "classroom_policies"]);
  assert.equal(record.variables[0].source.blockId, "p_a");
  assert.deepEqual(record.removeBodyIndices, [11, 14, 15]);
  assert.equal(semanticStructure.sections.find((section) => section.blockId === "p_caption").fullText, "Prepared By");
  assert.equal(record.variables[1].source.blockId, "p_policy");
});

test("paragraph-only preparer anchors from multiple explicit groups fail closed", () => {
  const record = { variables: [
    { name: "first_group", binding: "sign_off", source: { blockId: "p_a", signatoryRole: "prepared", signatoryGroupId: "group-a" } },
    { name: "second_group", binding: "sign_off", source: { blockId: "p_b", signatoryRole: "prepared", signatoryGroupId: "group-b" } },
  ] };
  assert.throws(() => consolidatePreparedSignatoryFields(record, { sections: [
    { blockId: "p_a", type: "paragraph", bodyIndex: 10 },
    { blockId: "p_b", type: "paragraph", bodyIndex: 11 },
  ] }), /belong to multiple groups/);
});

test("unowned sign-off paragraph in Signatures fails with a reviewable error", () => {
  const record = {
    variables: [
      { name: "prepared_by", label: "Prepared By", binding: "sign_off", source: { blockId: "tbl_12", rowIndex: 1, cellIndex: 0 } },
      { name: "unknown_signer", label: "Person", binding: "sign_off", source: { blockId: "p_8", sectionTitle: "Signatures" } },
    ],
  };
  assert.throws(() => consolidatePreparedSignatoryFields(record, { sections: [
    { blockId: "tbl_12", type: "table", bodyIndex: 10 },
    { blockId: "p_8", type: "paragraph", bodyIndex: 20, sectionTitle: "Signatures" },
  ] }), /Could not determine the role of signature paragraph 'unknown_signer'/);
});

test("explicit non-preparer sign-off fields remain editable in Signatures", () => {
  const record = {
    variables: [
      { name: "prepared_by", label: "Prepared By", binding: "sign_off", source: { blockId: "tbl_12", rowIndex: 1, cellIndex: 0 } },
      { name: "witness", label: "Witness", binding: "sign_off", sectionTitle: "III. TEACHING-LEARNING MATRIX", source: { blockId: "p_9", sectionTitle: "III. TEACHING-LEARNING MATRIX", signatoryRole: "other" } },
    ],
  };
  consolidatePreparedSignatoryFields(record, { sections: [
    { blockId: "tbl_12", type: "table", bodyIndex: 10 },
    { blockId: "p_9", type: "paragraph", bodyIndex: 20, sectionTitle: "Signatures" },
  ] });
  assert.deepEqual(record.variables.map((field) => field.name), ["prepared_by", "witness"]);
  assert.equal(record.variables[1].sectionTitle, "Signatures");
  assert.equal(record.variables[1].source.sectionTitle, "Signatures");
  assert.deepEqual(record.removeBodyIndices, []);
});

test("signature analysis consolidates mapped preparer paragraphs without claiming policy paragraphs", async () => {
  const signatureStructure = {
    sections: [
      {
        blockId: "tbl_20", type: "table", rows: 2, cols: 3, position: 90, bodyIndex: 90,
        sectionTitle: "Signatures",
        fullRows: [["Prepared:", "Reviewed:", "Approved:"], ["IAN BENITEZ", "FREDDIE B. PRIANNES", "ROSEL O. ONESA"]],
        cellParagraphs: [
          [[{ paragraphIndex: 0, text: "Prepared:" }], [{ paragraphIndex: 0, text: "Reviewed:" }], [{ paragraphIndex: 0, text: "Approved:" }]],
          [[{ paragraphIndex: 0, text: "IAN BENITEZ" }], [{ paragraphIndex: 0, text: "FREDDIE B. PRIANNES" }], [{ paragraphIndex: 0, text: "ROSEL O. ONESA" }]],
        ],
      },
      { blockId: "p_298", type: "paragraph", bodyIndex: 104, fullText: "Instructor Name" },
      { blockId: "p_299", type: "paragraph", bodyIndex: 105, fullText: "Instructor Designation" },
      { blockId: "p_300", type: "paragraph", bodyIndex: 109, fullText: "Additional Instructor Name" },
      { blockId: "p_301", type: "paragraph", bodyIndex: 110, fullText: "Additional Instructor Designation" },
      { blockId: "p_302", type: "paragraph", bodyIndex: 111, fullText: "Students must attend class punctually." },
    ],
  };
  const paragraphField = (name, label, blockId) => ({
    name, label, binding: "sign_off", sectionTitle: "VII. CLASSROOM POLICIES",
    source: { blockId, sectionTitle: "VII. CLASSROOM POLICIES", signatoryRole: "prepared" },
  });
  const macroVariables = [
    paragraphField("instructor_name", "Instructor Name", "p_298"),
    paragraphField("instructor_designation", "Instructor Designation", "p_299"),
    paragraphField("additional_instructor_name", "Additional Instructor Name", "p_300"),
    paragraphField("additional_instructor_designation", "Additional Instructor Designation", "p_301"),
    { name: "classroom_policies", label: "Classroom Policies", binding: "user_input", source: { blockId: "p_302" } },
  ];
  const formVariables = [
    { name: "prepared_by", label: "Prepared By", binding: "sign_off", source: { blockId: "tbl_20", rowIndex: 1, cellIndex: 0, sectionTitle: "Signatures" } },
    { name: "reviewed_by", label: "Reviewed By", binding: "program_chair_name", source: { blockId: "tbl_20", rowIndex: 1, cellIndex: 1, sectionTitle: "Signatures" } },
    { name: "approved_by", label: "Approved By", binding: "dean_name", source: { blockId: "tbl_20", rowIndex: 1, cellIndex: 2, sectionTitle: "Signatures" } },
  ];
  const result = await analyzeTemplateStructure(signatureStructure, {
    generateText: async ({ system }) => ({
      text: JSON.stringify(system === SYSTEM_PROMPT
        ? { variables: macroVariables, loops: [], lockedFields: [], replaceableRegions: [] }
        : { variables: formVariables }),
    }),
  });

  const byName = new Map(result.variables.map((variable) => [variable.name, variable]));
  assert.deepEqual([...byName.keys()], ["prepared_by", "reviewed_by", "approved_by", "classroom_policies"]);
  assert.equal(byName.get("prepared_by").source.sectionTitle, "Signatures");
  assert.equal(byName.get("prepared_by").richText, true);
  assert.equal(byName.get("prepared_by").locked, false);
  assert.deepEqual(result.removeBodyIndices, [104, 105, 109, 110]);
  assert.equal(byName.get("classroom_policies").source.blockId, "p_302");
});

test("signature analysis consolidates Prepared table continuation cells and extra faculty paragraphs", async () => {
  const signatureStructure = {
    sections: [
      {
        blockId: "stbl_2", type: "table", rows: 3, cols: 3, bodyIndex: 99, sectionTitle: "Signatures",
        fullRows: [["Prepared:", "Reviewed:", "Approved:"], ["IAN BENITEZ", "ROSEL ONESA", "CHALLIZ OMOROG"], ["Instructor", "Program Chair", "Dean"]],
      },
      { blockId: "p_292", type: "paragraph", bodyIndex: 106, fullText: "JONATHAN BALBUENA" },
      { blockId: "p_293", type: "paragraph", bodyIndex: 107, fullText: "Instructor" },
      { blockId: "p_294", type: "paragraph", bodyIndex: 111, fullText: "VINCENT CORTEZ" },
      { blockId: "p_295", type: "paragraph", bodyIndex: 112, fullText: "Instructor" },
      { blockId: "p_policy", type: "paragraph", bodyIndex: 113, fullText: "Classroom policy stays" },
    ],
  };
  const macroVariables = [
    ...["p_292", "p_293", "p_294", "p_295"].map((blockId, index) => ({
      name: `legacy_signer_${index + 1}`, label: `Source field ${index + 1}`, binding: "sign_off",
      sectionTitle: "III. TEACHING-LEARNING MATRIX",
      source: { blockId, signatoryRole: "prepared", sectionTitle: "III. TEACHING-LEARNING MATRIX" },
    })),
    { name: "classroom_policies", label: "Classroom Policies", binding: "user_input", source: { blockId: "p_policy" } },
  ];
  const formVariables = [
    { name: "prepared_by", label: "Prepared By", binding: "sign_off", source: { blockId: "stbl_2", rowIndex: 1, cellIndex: 0, bodyIndex: 101, signatoryRole: "prepared", sectionTitle: "Signatures" } },
    { name: "instructor_designation", label: "Instructor Designation", binding: "sign_off", source: { blockId: "stbl_2", rowIndex: 2, cellIndex: 0, bodyIndex: 102, signatoryRole: "prepared", sectionTitle: "Signatures" } },
    { name: "reviewed_by", label: "Reviewed By", binding: "program_chair_name", source: { blockId: "stbl_2", rowIndex: 1, cellIndex: 1, sectionTitle: "Signatures" } },
    { name: "approved_by", label: "Approved By", binding: "dean_name", source: { blockId: "stbl_2", rowIndex: 1, cellIndex: 2, sectionTitle: "Signatures" } },
  ];
  const result = await analyzeTemplateStructure(signatureStructure, {
    generateText: async ({ system }) => ({
      text: JSON.stringify(system === SYSTEM_PROMPT
        ? { variables: macroVariables, loops: [], lockedFields: [], replaceableRegions: [] }
        : { variables: formVariables }),
    }),
  });

  const byName = new Map(result.variables.map((field) => [field.name, field]));
  assert.deepEqual([...byName.keys()], ["prepared_by", "reviewed_by", "approved_by", "classroom_policies"]);
  assert.deepEqual(byName.get("prepared_by").source.preparedContinuationSources, [
    { blockId: "stbl_2", rowIndex: 2, cellIndex: 0, bodyIndex: 102, sectionTitle: "Signatures" },
  ]);
  assert.equal(byName.get("prepared_by").richText, true);
  assert.equal(byName.get("prepared_by").locked, false);
  assert.deepEqual(result.removeBodyIndices, [106, 107, 111, 112]);
  assert.equal(byName.get("classroom_policies").source.blockId, "p_policy");
});
