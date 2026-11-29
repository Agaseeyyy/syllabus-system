const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeBinding,
  isCareWeekFlagField,
} = require("../src/modules/templates/analysis/bindings");
const {
  getLoopArrayBounds,
  editableLoopFields,
  editableLoops,
} = require("../src/modules/templates/utils/ai-template-schema");
const {
  applyCourseMetadataToContents,
} = require("../src/modules/templates/structure/course-metadata");
const {
  prefillSelectedProgramOutcomesInContents,
} = require("../src/modules/templates/structure/program-outcomes");
const {
  findProgramOutcomesInLockedFields,
  parseProgramOutcomes,
  isStackedOutcomeText,
} = require("../src/modules/templates/utils/parse-program-outcomes");
const {
  deriveOutcomeLayout,
} = require("../src/modules/templates/analysis/derive/structure-phases");

const META = {
  course: {
    title: "Enterprise Coding and Code Practices",
    courseCode: "IT4113",
    units: 3,
    classes: [
      { type: "LECTURE", hours: 18 },
      { type: "LAB", hours: 54 },
    ],
  },
  programCourse: {
    courseDescription: "A course about practices.",
    prerequisites: "IT316",
    program: { name: "BSIT" },
    instructors: [{ name: "A", email: "a@x.edu", title: "Instructor" }],
  },
  semester: "1st Semester",
  academicYear: "2026-2027",
  yearLevel: 3,
};

test("normalizeBinding keeps canonical and dotted bindings, drops unknown", () => {
  assert.equal(normalizeBinding(" Course_Title ", "v1"), "course_title");
  assert.equal(normalizeBinding("course.instructors.names", "v2"), "course.instructors.names");
  assert.equal(normalizeBinding("totally_made_up_role", "v3"), undefined);
  assert.equal(normalizeBinding("", "v4"), undefined);
  assert.equal(normalizeBinding(undefined, "v5"), undefined);
});

test("care-week detection is binding-only (name guess deleted in Phase 5)", () => {
  assert.equal(isCareWeekFlagField({ binding: "care_week_flag", name: "week_mode" }), true);
  assert.equal(isCareWeekFlagField({ name: "show_care_week" }), false);
  assert.equal(isCareWeekFlagField({ name: "topics" }), false);

  const loop = {
    name: "weekly_plan",
    fields: [
      { name: "topics" },
      { name: "care_marker", binding: "care_week_flag" },
    ],
  };
  assert.deepEqual(
    editableLoopFields(loop).map((f) => f.name),
    ["topics"],
  );
  const [mapped] = editableLoops({ variables: [], loops: [loop] }, new Set());
  assert.equal(mapped.supportsCareWeek, true);

  // Legacy shape: an unbound show_care_week column no longer toggles the
  // capability — the loop must be re-analyzed so the classifier binds it.
  const legacy = {
    name: "weekly_plan_legacy",
    fields: [{ name: "topics" }, { name: "show_care_week" }],
  };
  const [legacyMapped] = editableLoops({ variables: [], loops: [legacy] }, new Set());
  assert.equal(legacyMapped.supportsCareWeek, false);
});

test("loop row bounds come from bindings, not loop names", () => {
  const bounds = (loop) => getLoopArrayBounds(loop, {});
  assert.deepEqual(bounds({ name: "reading_list", binding: "references", fields: [{ name: "title" }] }), {
    minItems: 15,
    maxItems: 25,
  });
  assert.deepEqual(bounds({ name: "deliverables", binding: "course_requirements", fields: [{ name: "item" }] }), {
    minItems: 1,
    maxItems: 6,
  });
  const co = bounds({ name: "outcome_rows", binding: "course_outcomes", fields: [{ name: "text" }] });
  assert.ok(co.minItems >= 2 && co.maxItems >= 15);
  assert.deepEqual(bounds({ name: "matrix", binding: "program_outcomes", fields: [{ name: "text" }] }), {
    minItems: 1,
    maxItems: 12,
  });
});

test("unbound loops take neutral bounds, never a name guess (Phase 5)", () => {
  const warnings = [];
  const original = console.warn;
  console.warn = (msg) => warnings.push(String(msg));
  try {
    assert.deepEqual(getLoopArrayBounds({ name: "suggested_references", fields: [{ name: "c" }] }, {}), {
      minItems: 1,
      maxItems: 40,
    });
    assert.deepEqual(getLoopArrayBounds({ name: "course_outcome_matrix", fields: [{ name: "c" }] }, {}), {
      minItems: 1,
      maxItems: 40,
    });
  } finally {
    console.warn = original;
  }
  assert.deepEqual(warnings, [], "no binding fallback may fire");
});

test("course metadata autofill resolves variables by binding, not by name", () => {
  const structure = {
    variables: [
      { name: "banner_line_one", binding: "course_title" },
      { name: "odd_hours_cell", binding: "contact_hours_lec" },
      // Metadata-looking names WITHOUT a binding stay empty: the name-pattern
      // dictionary was deleted in Phase 5, so only a validator issue or
      // re-analysis can assign the role.
      { name: "course_title", binding: "user_input" },
    ],
    loops: [],
  };
  const contents = applyCourseMetadataToContents({}, structure, META);
  assert.equal(contents.banner_line_one, META.course.title);
  assert.equal(contents.odd_hours_cell, "18");
  assert.equal(contents.course_title, "");
});

test("cover course titles are uppercase and bold without changing Course Information titles", () => {
  const structure = { variables: [
    { name: "cover_title", binding: "course_title" },
    { name: "information_title", binding: "course_title", source: { cellIndex: 2 } },
  ], loops: [] };
  const result = applyCourseMetadataToContents({}, structure, META, { boldCourseTitle: true });
  assert.equal(result.cover_title, "<p><strong>ENTERPRISE CODING AND CODE PRACTICES</strong></p>");
  assert.equal(result.information_title, META.course.title);
});

test("creation seeds editable Prepared By from assigned instructors with bold names and ranks below", () => {
  const structure = { variables: [{ name: "prepared_by", binding: "sign_off", valueSource: "user", locked: false, richText: true }], loops: [] };
  const metadata = { programCourse: { instructors: [
    { name: "Ana & Cruz", title: "Assistant Professor <II>" },
    { name: "Ben Reyes", title: null },
  ] } };
  const result = applyCourseMetadataToContents({}, structure, metadata, { seedPreparedBy: true });
  assert.equal(result.prepared_by, "<p><strong>ANA &amp; CRUZ</strong></p><p>Assistant Professor &lt;II&gt;</p><p></p><p><strong>BEN REYES</strong></p>");
  assert.equal(structure.variables[0].locked, false);
  assert.equal(structure.variables[0].valueSource, "user");
});

test("post-nominal credentials are appended to instructor names in signatories", () => {
  const structure = { variables: [
    { name: "prepared_by", binding: "sign_off", valueSource: "user", locked: false, richText: true },
    { name: "instructor_names", binding: "course.instructors.names", valueSource: "course" },
  ], loops: [] };
  const render = (instructors) => applyCourseMetadataToContents(
    {},
    structure,
    { programCourse: { instructors } },
    { seedPreparedBy: true },
  );

  // Stored without commas; the renderer supplies them. The position keeps its
  // authored casing under the uppercase name.
  const single = render([
    { name: "Jose P. Laurel", credentials: "MIT", title: "Instructor I" },
  ]);
  assert.equal(
    single.prepared_by,
    "<p><strong>JOSE P. LAUREL, MIT</strong></p><p>Instructor I</p>",
  );
  assert.equal(single.instructor_names, "Jose P. Laurel, MIT");

  // Multiple credentials are comma-separated, and legacy values with a comma
  // already in them normalize to the same output.
  assert.equal(
    render([{ name: "Jose P. Laurel", credentials: "MIT PhD" }]).instructor_names,
    "Jose P. Laurel, MIT, PhD",
  );
  assert.equal(
    render([{ name: "Jose P. Laurel", credentials: "MIT, PhD" }]).instructor_names,
    "Jose P. Laurel, MIT, PhD",
  );

  // One blank paragraph separates signatory blocks so a second instructor does
  // not run into the first instructor's designation.
  const multiple = render([
    { name: "Jose P. Laurel", credentials: "MIT", title: "Instructor I" },
    { name: "Andres B. Bonifacio", credentials: "PhD", title: "Assistant Professor III" },
  ]);
  assert.equal(
    multiple.prepared_by,
    "<p><strong>JOSE P. LAUREL, MIT</strong></p><p>Instructor I</p><p></p>" +
      "<p><strong>ANDRES B. BONIFACIO, PhD</strong></p><p>Assistant Professor III</p>",
  );
});

test("Prepared By creation defaults preserve authored credentials and do not affect other signers", () => {
  const structure = { variables: [
    { name: "prepared_by", binding: "sign_off", valueSource: "user", locked: false },
    { name: "other_signer", binding: "sign_off", valueSource: "user", source: { signatoryRole: "other" } },
    { name: "fixed_preparer", binding: "sign_off", valueSource: "template", locked: true, source: { signatoryRole: "prepared" } },
  ], loops: [] };
  const authored = "<p><strong>Ana Cruz, PhD</strong></p><p>Professor III</p>";
  const initial = { prepared_by: authored, fixed_preparer: "Institution signer" };
  const result = applyCourseMetadataToContents(initial, structure, META, { seedPreparedBy: true, overwrite: true });
  assert.equal(result.prepared_by, authored);
  assert.equal(result.other_signer, "");
  assert.equal(result.fixed_preparer, "Institution signer");
  assert.equal(applyCourseMetadataToContents({}, structure, META).prepared_by, "");
});

test("Prepared By handles renamed anchors, empty assignments and blank rich text without inventing ranks", () => {
  const structure = { variables: [{ name: "faculty_signature", binding: "sign_off", valueSource: "user", source: { signatoryRole: "prepared" } }], loops: [] };
  assert.equal(applyCourseMetadataToContents({}, structure, { programCourse: { instructors: [] } }, { seedPreparedBy: true }).faculty_signature, "");
  const result = applyCourseMetadataToContents({ faculty_signature: "<p>&nbsp;</p>" }, structure, { programCourse: { instructors: [{ name: "Ana Cruz" }] } }, { seedPreparedBy: true });
  assert.equal(result.faculty_signature, "<p><strong>ANA CRUZ</strong></p>");
});

test("prerequisites binding renders combined Pre/Co with a slash, or None", () => {
  const structure = {
    variables: [{ name: "pre_co_cell", binding: "prerequisites" }],
    loops: [],
  };
  const cell = (prerequisites, corequisites) => {
    const meta = {
      ...META,
      programCourse: { ...META.programCourse, prerequisites, corequisites },
    };
    return applyCourseMetadataToContents({}, structure, meta).pre_co_cell;
  };
  // Both sides: prerequisites first, a single slash, then co-requisites.
  assert.equal(cell("TEST-101,TEST-102", "SAMPLE-Co"), "TEST-101,TEST-102/SAMPLE-Co");
  // One-sided values drop the slash; stray spaces inside the CSV are trimmed.
  assert.equal(cell("TEST-101, TEST-102", ""), "TEST-101,TEST-102");
  assert.equal(cell("", "SAMPLE-Co"), "SAMPLE-Co");
  // Neither side has codes: the field reads "None".
  assert.equal(cell("", ""), "None");
  assert.equal(cell(null, undefined), "None");
});

test("semester binding renders superscript ordinal plus S/Y academic year", () => {
  const structure = {
    variables: [{ name: "term_cell", binding: "semester" }],
    loops: [],
  };
  const cell = (semester, academicYear) =>
    applyCourseMetadataToContents(
      {},
      structure,
      { ...META, semester, academicYear },
    ).term_cell;
  // The ordinal suffix is wrapped in <sup>; the field renders it as rich text.
  assert.equal(cell("1st Semester", "2026-2027"), "1<sup>st</sup> Semester, S/Y 2026-2027");
  assert.equal(cell("2nd Semester", "2026-2027"), "2<sup>nd</sup> Semester, S/Y 2026-2027");
  // A term with no ordinal stays literal, no <sup> injected.
  assert.equal(cell("Summer", "2026-2027"), "Summer, S/Y 2026-2027");
  // No academic year: drop the dangling ", S/Y" suffix.
  assert.equal(cell("1st Semester", ""), "1<sup>st</sup> Semester");
});

test("degree_program binds to the program name, not the course title", () => {
  assert.equal(normalizeBinding("degree_program", "v_dp"), "degree_program");
  const structure = {
    variables: [
      { name: "program_line", binding: "degree_program" },
      { name: "title_line", binding: "course_title" },
    ],
    loops: [],
  };
  const contents = applyCourseMetadataToContents({}, structure, META);
  assert.equal(contents.program_line, "BSIT");
  assert.equal(contents.title_line, META.course.title);
  // No program on the record: an empty value, never a course-title fallback.
  const noProgram = applyCourseMetadataToContents({}, structure, {
    ...META,
    programCourse: { ...META.programCourse, program: undefined },
  });
  assert.equal(noProgram.program_line, "");
});

test("PO prefill anchors a fully locked matrix via field binding", () => {
  const structure = {
    variables: [{ name: "pos_block", binding: "program_outcomes" }],
    loops: [
      {
        name: "po_matrix",
        fields: [
          { name: "po_anchor", locked: true, binding: "program_outcomes" },
          { name: "pi_text", locked: true },
        ],
      },
    ],
  };
  const contents = prefillSelectedProgramOutcomesInContents(
    { po_matrix: [{ po_anchor: "PO1: old", pi_text: "PI 1: old" }] },
    structure,
    ["Be able to do X", "Be able to do Y"],
  );
  assert.equal(contents.pos_block, "PO1: Be able to do X\nPO2: Be able to do Y");
  assert.deepEqual(
    contents.po_matrix.map((row) => row.po_anchor),
    ["PO1: Be able to do X", "PO2: Be able to do Y"],
  );
});

test("PO prefill renumbers paired PI labels inside HTML locked cells", () => {
  const structure = {
    variables: [],
    loops: [{
      name: "po_matrix",
      fields: [
        { name: "po", locked: true, binding: "program_outcomes" },
        { name: "pi", locked: true },
      ],
    }],
  };
  const lockedFields = {
    po_matrix: [1, 2, 3].map((n) => ({
      po: `<p style="text-align:justify">PO${n}: Outcome ${n} description.</p>`,
      pi: `<p style="text-align:justify">PI ${n}: Indicator ${n} detail.</p>`,
    })),
  };
  const selected = [
    { id: "PO1", text: "Outcome 1 description." },
    { id: "PO3", text: "Outcome 3 description." },
  ];
  const contents = prefillSelectedProgramOutcomesInContents(
    { po_matrix: lockedFields.po_matrix.map((r) => ({ ...r })) },
    structure,
    selected,
    lockedFields,
  );
  assert.equal(contents.po_matrix.length, 2);
  const [row0, row1] = contents.po_matrix;
  assert.equal(row0.po, "PO1: Outcome 1 description.");
  assert.equal(row1.po, "PO2: Outcome 3 description.");
  // Each PO keeps the PI from its own template row, renumbered sequentially,
  // with the <p> wrapper and description text preserved around the label.
  assert.equal(row0.pi, '<p style="text-align:justify">PI 1: Indicator 1 detail.</p>');
  assert.equal(row1.pi, '<p style="text-align:justify">PI 2: Indicator 3 detail.</p>');
});

test("label-sync guard skips non-positional labels and unlocked cells", () => {
  const structure = {
    variables: [],
    loops: [{
      name: "po_matrix",
      fields: [
        { name: "po", locked: true, binding: "program_outcomes" },
        { name: "pi", locked: true },
        { name: "note" },
      ],
    }],
  };
  const existingRows = [
    { po: "PO1: Alpha outcome text", pi: "PI 1: alpha indicator", note: "instructor kept this" },
    { po: "PO2: Beta outcome text", pi: "PEO 7: a long-term objective", note: "" },
  ];
  const selected = [
    { id: "PO2", text: "Beta outcome text" },
    { id: "PO1", text: "Alpha outcome text" },
  ];
  const contents = prefillSelectedProgramOutcomesInContents(
    { po_matrix: existingRows.map((r) => ({ ...r })) },
    structure,
    selected,
    {},
  );
  const [row0, row1] = contents.po_matrix;
  // "PEO 7" sits in template row 2 — the number does not track row position,
  // so it is a reference, not a sequence label: leave it alone.
  assert.equal(row0.po, "PO1: Beta outcome text");
  assert.equal(row0.pi, "PEO 7: a long-term objective");
  // "PI 1" does track its template row (row 1) and follows it to position 2.
  assert.equal(row1.po, "PO2: Alpha outcome text");
  assert.equal(row1.pi, "PI 2: alpha indicator");
  // Unlocked cells are user data: copied verbatim, never renumbered.
  assert.equal(row1.note, "instructor kept this");
  assert.equal(row0.note, "");
});

test("PO prefill writes one stacked row and re-stamps clobbered locked cells", () => {
  const stacked = [1, 2, 3]
    .map((n) => `<p><strong>PO${n}:</strong><strong> </strong>Stacked outcome ${n}.</p>`)
    .join("");
  const structure = {
    variables: [],
    loops: [{
      name: "framework",
      fields: [
        { name: "core_values", locked: true },
        { name: "program_outcomes", locked: true, binding: "program_outcomes" },
        { name: "course_outcomes" },
      ],
    }],
  };
  const lockedFields = {
    framework: [{
      core_values: "<p>CSPC shall pursue its mission.</p>",
      program_outcomes: stacked,
    }],
  };
  // A previous buggy prefill wrote one PO per row into core_values and left
  // the bound cell empty.
  const clobbered = {
    framework: [
      { core_values: "PO1: Stacked outcome 1.", program_outcomes: "", course_outcomes: "CO1: instructor CO" },
      { core_values: "PO2: Stacked outcome 3.", program_outcomes: "", course_outcomes: "" },
    ],
  };
  const selected = [
    { id: "PO1", text: "Stacked outcome 1." },
    { id: "PO3", text: "Stacked outcome 3." },
  ];
  const contents = prefillSelectedProgramOutcomesInContents(clobbered, structure, selected, lockedFields);
  assert.equal(contents.framework.length, 1);
  const [row] = contents.framework;
  assert.equal(row.core_values, lockedFields.framework[0].core_values);
  assert.equal(
    row.program_outcomes,
    "<p><strong>PO1:</strong> Stacked outcome 1.</p><p><strong>PO2:</strong> Stacked outcome 3.</p>",
  );
  assert.equal(row.course_outcomes, "CO1: instructor CO");
});

test("loops without a program_outcomes binding stay byte-identical (text sweep deleted)", () => {
  const structure = {
    variables: [],
    loops: [{
      name: "legacy_matrix",
      fields: [{ name: "cell", locked: true }, { name: "other" }],
    }],
  };
  const original = console.warn;
  const warnings = [];
  console.warn = (msg) => warnings.push(String(msg));
  try {
    const contents = { legacy_matrix: [{ cell: "PO1: some outcome", other: "x" }] };
    const out = prefillSelectedProgramOutcomesInContents(
      contents, structure, [{ id: "PO1", text: "some outcome" }], {},
    );
    assert.deepEqual(out.legacy_matrix, contents.legacy_matrix);
    assert.ok(warnings.some((w) => w.includes("legacy_matrix")), "the gap must be reported loudly");
  } finally {
    console.warn = original;
  }
});

test("PO catalog takes only PO-led cells and tolerates stray <strong> fragments", () => {
  const stacked = [1, 2]
    .map((n) => `<p><strong>PO${n}:</strong><strong> </strong>Outcome number ${n}.</p>`)
    .join("");
  const catalog = findProgramOutcomesInLockedFields({
    framework: [
      {
        program_outcomes: stacked,
        indicators: "<p>PI 1: some indicator.</p>",
        prose: "The program aims to develop skilled professionals.",
      },
    ],
  });
  assert.deepEqual(catalog, [
    { id: "PO1", text: "Outcome number 1." },
    { id: "PO2", text: "Outcome number 2." },
  ]);
});

test("isStackedOutcomeText needs two distinct PO labels", () => {
  assert.equal(isStackedOutcomeText("<p>PO1: one.</p><p>PO2: two.</p>"), true);
  assert.equal(isStackedOutcomeText("<p>PO1: one. Aligns with PO1: no wait same id.</p>"), false);
  assert.equal(isStackedOutcomeText("PO1: one.</p>supports PO2 alignment"), false);
  assert.equal(isStackedOutcomeText("PO1: one. PO2: two. PO3: three."), true);
  assert.equal(isStackedOutcomeText("Just prose about outcomes."), false);
  assert.equal(isStackedOutcomeText(undefined), false);
});

test("plain-text PO parsing keeps the lenient fallback outside the catalog", () => {
  assert.deepEqual(parseProgramOutcomes("An outcome stated without any label."), [
    { id: "PO1", text: "An outcome stated without any label." },
  ]);
  assert.deepEqual(parseProgramOutcomes("An outcome stated without any label.", { requireLabels: true }), []);
});

test("deriveOutcomeLayout persists the stacked-cell flag from table geometry", () => {
  const semanticStructure = {
    sections: [{
      blockId: "tbl_9",
      type: "table",
      rows: 2,
      cols: 2,
      fullRows: [
        ["Core Values", "PO1: Alpha.<p>PO2: Beta.</p>"],
        ["", "PO1: Alpha. PO2: Beta."],
      ],
    }],
  };
  const result = {
    loops: [
      { name: "stacked", source: { tableBlockId: "tbl_9" }, fields: [{ name: "po", cellIndex: 1, binding: "program_outcomes" }] },
      { name: "unbound", source: { tableBlockId: "tbl_9" }, fields: [{ name: "cell", cellIndex: 1 }] },
    ],
  };
  deriveOutcomeLayout(result, semanticStructure);
  assert.equal(result.loops[0].outcomeLayout, "stacked_cell");
  assert.equal(result.loops[1].outcomeLayout, undefined);
});

test("stacked layout uses semantic columns before binding assignment and arbitrary outcome labels", () => {
  for (const field of [{ semanticRole: "program_outcome" }, { semantic: { role: "program_outcome", confirmed: false } }]) {
    const result = { loops: [{ name: "opaque", source: { tableBlockId: "tbl_9", templateRowIndex: 1 }, fields: [
      { name: "a", valueSource: "template", cellIndex: 0 },
      { name: "b", ...field, binding: "user_input", cellIndex: 1 },
    ] }] };
    deriveOutcomeLayout(result, { sections: [{ blockId: "tbl_9", fullRows: [["Institution", "Competencies"], ["Fixed values", "First competency\nSecond competency"]] }] });
    assert.equal(result.loops[0].outcomeLayout, "stacked_cell");
  }
});

test("stacked outcome detection anchors to the PO column after template-owned columns are excluded", () => {
  const semanticStructure = { sections: [{
    blockId: "tbl_alignment",
    type: "table",
    rows: 3,
    cols: 5,
    fullRows: [
      ["Intended Learning Outcomes", "", "", "", ""],
      ["Core Values", "Institutional Learning Outcomes", "Program Educational Objectives", "Program Outcomes", "Course Outcomes"],
      ["Core text", "ILO1: Text", "PEO1: Text", "PO1: One. PO2: Two.", "CO1: Example."],
    ],
  }] };
  const classification = { loops: [{
    name: "alignment",
    source: { tableBlockId: "tbl_alignment", templateRowIndex: 2, rowSpan: 1 },
    fields: [
      { name: "ilos", cellIndex: 1, valueSource: "template", locked: true },
      { name: "peos", cellIndex: 2, valueSource: "template", locked: true },
      { name: "pos", cellIndex: 3, binding: "program_outcomes", valueSource: "program" },
    ],
  }] };
  deriveOutcomeLayout(classification, semanticStructure);
  assert.equal(classification.loops[0].outcomeLayout, "stacked_cell");
});

test("stacked collapse folds one-course-outcome-per-row into the single row", () => {
  const structure = {
    variables: [],
    loops: [
      {
        name: "outcome_based_curriculum_framework",
        outcomeLayout: "stacked_cell",
        fields: [
          { name: "core_values", locked: true, binding: undefined },
          { name: "program_outcomes", locked: true, binding: "program_outcomes" },
          { name: "course_outcomes" },
        ],
      },
    ],
  };
  const lockedFields = {
    outcome_based_curriculum_framework: [
      { core_values: "<p>CSPC mission text</p>", program_outcomes: "<p>PO1: template</p>", course_outcomes: "" },
    ],
  };
  // An AI accept can leave one CO per row; collapsing to the stacked single
  // row must keep every CO, not just the first row's.
  const contents = {
    outcome_based_curriculum_framework: [
      { core_values: "", program_outcomes: "<p>PO1: Stacked.</p><p>PO2: Stacked too.</p>", course_outcomes: "CO1: First outcome." },
      { core_values: "", program_outcomes: "", course_outcomes: "CO2: Second outcome." },
      { core_values: "", program_outcomes: "", course_outcomes: "CO3: Third outcome." },
    ],
  };
  const selected = [
    { id: "PO1", text: "Stacked." },
    { id: "PO2", text: "Stacked too." },
  ];
  const out = prefillSelectedProgramOutcomesInContents(contents, structure, selected, lockedFields);
  const rows = out.outcome_based_curriculum_framework;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].course_outcomes, "CO1: First outcome.\n\nCO2: Second outcome.\n\nCO3: Third outcome.");
  assert.equal(rows[0].core_values, "<p>CSPC mission text</p>");
  assert.equal(
    rows[0].program_outcomes,
    "<p><strong>PO1:</strong> Stacked.</p><p><strong>PO2:</strong> Stacked too.</p>",
  );
});

test("stacked template-owned matrix seeds static cells once and leaves CO editable for one-row generation", () => {
  const structure = {
    variables: [],
    loops: [{
      name: "alignment",
      binding: "constructive_alignment",
      valueSource: "program",
      semantic: { id: "matrix", role: "program_matrix", confirmed: true },
      outcomeLayout: "stacked_cell",
      source: { tableBlockId: "tbl_1", templateRowIndex: 2, rowSpan: 1 },
      fields: [
        { name: "core_values", cellIndex: 0, valueSource: "template", locked: true },
        { name: "ilos", cellIndex: 1, valueSource: "template", locked: true },
        { name: "peos", cellIndex: 2, valueSource: "template", locked: true },
        { name: "program_outcomes", cellIndex: 3, binding: "program_outcomes", valueSource: "program", locked: false },
        { name: "course_outcomes", cellIndex: 4, binding: "course_outcomes", valueSource: "user", locked: false },
      ],
    }],
  };
  const lockedFields = { alignment: [{
    core_values: "Core text",
    ilos: "ILO1: Template text",
    peos: "PEO1: Template text",
    program_outcomes: "PO1: Source example",
    course_outcomes: "CO1: Uploaded example",
  }] };
  const contents = { alignment: [{ program_outcomes: "", course_outcomes: "" }] };
  const result = prefillSelectedProgramOutcomesInContents(contents, structure, [
    { id: "PO1", text: "Catalog outcome" },
    { id: "PO2", text: "Another catalog outcome" },
  ], lockedFields);
  const [row] = result.alignment;
  assert.equal(result.alignment.length, 1);
  assert.equal(row.core_values, "Core text");
  assert.equal(row.ilos, "ILO1: Template text");
  assert.equal(row.peos, "PEO1: Template text");
  assert.equal(row.program_outcomes, "<p><strong>PO1:</strong> Catalog outcome</p><p><strong>PO2:</strong> Another catalog outcome</p>");
  assert.equal(row.course_outcomes, "");
  assert.deepEqual(editableLoopFields(structure.loops[0]).map(field => field.name), ["course_outcomes"]);
  assert.deepEqual(getLoopArrayBounds(structure.loops[0]), { minItems: 1, maxItems: 1 });
});
