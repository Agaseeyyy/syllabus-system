const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");
const {
  buildAnnotationPrompt,
  mapDocumentAnnotations,
  carryForwardSpans,
} = require(path.join(SRC, "modules/annotations/semantic-mapping"));
const {
  stripUnresolvedPlaceholders,
} = require(path.join(SRC, "modules/templates/utils/build-placeholder-contents"));
const { descriptiveDocxFilename } = require(path.join(SRC, "modules/templates/utils/export-filename"));
const { defaultAnnotationDimensions } = require("@syllabus-system/shared");

process.env.ANNOTATION_AI_ENABLED = "true";

const STRUCTURE = {
  variables: [
    // Course-filled, generation-disabled: the QA draft's real shape.
    { name: "course_description", valueSource: "course", aiConfig: { enabled: false } },
    { name: "prepared_by", valueSource: "user", binding: "sign_off" },
    { name: "noted_by", valueSource: "user" },
    { name: "_internal_note", valueSource: "user" },
    { name: "course_title", valueSource: "course" },
  ],
  loops: [
    {
      name: "learning_plan",
      valueSource: "course",
      semantic: { role: "learning_plan", confirmed: true },
      topicSdgFieldId: "f_content",
      fields: [
        { name: "content", valueSource: "user", semantic: { confirmed: true, role: "learning_content", id: "f_content" } },
        { name: "outcomes", valueSource: "user" },
        { name: "assessment", valueSource: "user" },
        { name: "resources", valueSource: "course" },
      ],
    },
    {
      name: "program_outcomes",
      valueSource: "program",
      fields: [{ name: "outcome", valueSource: "program" }, { name: "code", valueSource: "template" }],
    },
    {
      name: "alignment",
      valueSource: "program",
      fields: [{ name: "alignment", valueSource: "program" }],
    },
    {
      name: "course_requirements",
      valueSource: "user",
      fields: [{ name: "requirement", valueSource: "user" }],
    },
  ],
};

function contents() {
  return {
    course_description: "<p>Students examine gender-responsive design and AI ethics.</p>",
    prepared_by: "<p>JUAN DELA CRUZ</p>",
    noted_by: "<p>MARIA SANTOS</p>",
    _internal_note: "<p>Gender and development</p>",
    course_title: "<p>Capstone Project 2</p>",
    course_outcomes: [{ outcome: "<p>Apply AI tools responsibly in projects.</p>", code: "<p>CO1</p>" }],
    learning_plan: [{
      content: "<p>Week 1: inclusive design workshop.</p>",
      outcomes: "<p>Explain why inclusive design matters.</p>",
      assessment: "<p>Similarity reports from Turnitin are reviewed for academic integrity.</p>",
      resources: "<p>Grammarly writing support.</p>",
    }],
    program_outcomes: [{ outcome: "<p>Demonstrate social responsibility in practice.</p>", code: "<p>PO1</p>" }],
    alignment: [{ alignment: "<p>PO1 aligns with CO1 through the capstone.</p>" }],
    course_requirements: [{ requirement: "<p>Attend the gender-awareness seminar.</p>" }],
  };
}

function modelReturning(quote = "gender-responsive") {
  const calls = [];
  return {
    calls,
    async callModel(fields) {
      calls.push(fields);
      return {
        fields: fields.map(entry => ({
          id: entry.id,
          annotations: [{ key: "gad", quote }],
        })),
      };
    },
  };
}

test("annotation eligibility reads course-filled prose and skips signatories", async () => {
  const stub = modelReturning();
  await mapDocumentAnnotations(contents(), STRUCTURE, {
    dimensions: defaultAnnotationDimensions(),
    programId: "prog_eligibility",
    callModel: stub.callModel,
  });
  const sentFields = stub.calls.flat();
  const sentNames = sentFields.map(entry => entry.field);
  assert.ok(sentNames.includes("course_description"), "course-filled description is sent");
  assert.equal(sentNames.includes("prepared_by"), false, "prepared_by is a signature field");
  assert.equal(sentNames.includes("noted_by"), false);
  assert.equal(sentNames.includes("_internal_note"), false, "private keys never leave");
  assert.equal(sentNames.includes("course_title"), false, "a pure metadata label is not annotatable");
  for (const section of ["program_outcomes", "alignment", "course_requirements"]) {
    assert.ok(sentFields.some(entry => entry.section === section), `${section} prose is sent`);
  }
  const planFields = sentFields.filter(entry => entry.section === "learning_plan").map(entry => entry.field);
  for (const column of ["content", "outcomes", "assessment", "resources"]) {
    assert.ok(planFields.includes(column), `plan column ${column} is sent`);
  }
  assert.equal(planFields.includes("code"), false, "a template-owned code column is skipped");
  assert.ok(sentFields.some(entry => entry.section === "learning_plan"), "topic content is sent");
});

test("a second run with new unmarked text still calls the model", async () => {
  const dimensions = defaultAnnotationDimensions();
  const first = modelReturning();
  const one = await mapDocumentAnnotations(contents(), STRUCTURE, {
    dimensions,
    programId: "prog_rerun",
    callModel: first.callModel,
  });
  assert.ok(first.calls.length >= 1, "the pass calls the model");
  assert.ok(one.mappings.length > 0);

  // Same content and configuration: nothing changed, so the pass is skipped.
  const repeat = modelReturning();
  await mapDocumentAnnotations(contents(), STRUCTURE, {
    dimensions,
    programId: "prog_rerun",
    callModel: repeat.callModel,
  });
  assert.equal(repeat.calls.length, 0, "an unchanged document is not re-sent");

  // New unmarked prose: the document hash changed, so the model runs again.
  const edited = contents();
  edited.course_description = "<p>Students examine gender-responsive design and AI ethics, plus accessibility.</p>";
  const third = modelReturning();
  await mapDocumentAnnotations(edited, STRUCTURE, {
    dimensions,
    programId: "prog_rerun",
    callModel: third.callModel,
  });
  assert.ok(third.calls.length >= 1, "edited content is re-sent");
});

test("the prompt carries the four-block reference-document marking rules", () => {
  const prompt = buildAnnotationPrompt(defaultAnnotationModules());
  // Block 1: one test per dimension, plus what fails each test.
  assert.match(prompt, /GAD test: does the clause require gender-responsive, equitable or inclusive treatment of people\?/);
  assert.match(prompt, /The gad test asks whether a group's equitable participation is at stake\./);
  assert.match(prompt, /Accessibility or accommodation marks gad when it names a group whose participation is at stake\./);
  assert.match(prompt, /Accessibility or accommodation with no named group fails the gad test\./);
  assert.match(prompt, /A named tool passes only when the tool itself is AI-driven\./);
  assert.match(prompt, /fails this test by itself/);
  assert.match(prompt, /If the tool character is unclear, mark no ai span for that tool\./);
  assert.match(prompt, /SDG test: does the clause name a goal, a goal number, or a concrete goal area\?/);
  assert.match(prompt, /A goal ID or a short goal list can pass this test\./);
  assert.match(prompt, /A general effect on society fails this test\./);
  assert.doesNotMatch(prompt, /bare tool name|never AI content by itself, in any cell|text itself states the tool's AI purpose/);
  // Block 2: clause scope, verbatim quotes, no overlaps.
  assert.match(prompt, /Quote the clause, not the sentence\./);
  assert.match(prompt, /A clause has one predicate\./);
  assert.match(prompt, /Split a quote only at a new predicate, except a list that names dimensions\./);
  assert.match(prompt, /A comma list has no new predicate, except a list that names dimensions\./);
  assert.match(prompt, /A sentence that names two or more dimensions enumerates them in a list\./);
  assert.match(prompt, /In that list, mark each named dimension with its own quote and its own key\./);
  assert.match(prompt, /Never put two dimensions in one quote\./);
  assert.doesNotMatch(prompt, /overrides the one-clause-one-key rule/);
  assert.match(prompt, /Quote the clause that carries the test\./);
  assert.match(prompt, /Stop the quote at the end of that clause\./);
  assert.match(prompt, /Do not include a trailing purpose, reason or consequence phrase\./);
  assert.match(prompt, /When a cell contains the mandated institutional clause, the quote is exactly that clause text and nothing more\./);
  assert.match(prompt, /Do not mark a single concept word\./);
  assert.match(prompt, /Do not overlap spans\./);
  assert.match(prompt, /Do not repeat a quote\./);
  assert.doesNotMatch(prompt, /when one clause is GAD and another is AI, mark only the GAD clause/);
  // Concrete mandated-indicator example: two clauses, two quotes, never one
  // whole-sentence quote covering both dimensions.
  assert.match(prompt, /Example: this indicator states one gad clause and one ai clause\./);
  assert.match(prompt, /Return the gad quote 'ethical, inclusive and gender-responsive practice'\./);
  assert.match(prompt, /Do not return one quote for both clauses\./);
  // Block 3: precedence per clause — one clause, one key, first fit wins.
  assert.match(prompt, /Precedence: gad, then ai, then sdg\./);
  assert.match(prompt, /If one clause fits two dimensions, mark only the first fitting key\./);
  assert.match(prompt, /Items in one list belong to one clause, except a list that names dimensions\./);
  assert.match(prompt, /Apply precedence to the whole clause, except across a list that names dimensions\./);
  // Block 4: one positive example per dimension, quote boundary only.
  // No fixture sentence may appear (the tester measures independently).
  assert.match(prompt, /GAD example text: 'Critique how scheduling assumptions exclude caregivers from laboratory rotations'\./);
  assert.match(prompt, /Mark the gad quote 'scheduling assumptions exclude caregivers'\./);
  assert.match(prompt, /AI example text: 'Document every prompt used with a code-generation assistant in the appendix'\./);
  assert.match(prompt, /Mark the ai quote 'every prompt used with a code-generation assistant'\./);
  assert.match(prompt, /SDG example text: 'Recommend server consolidation to cut campus electricity use'\./);
  assert.match(prompt, /Mark the sdg quote 'server consolidation to cut campus electricity use'\./);
  assert.doesNotMatch(prompt, /Provide accessible documentation for students with disabilities|Statistical analysis is performed with SPSS and R|Students may use Grammarly|Analyze the local and global impact of data-driven decisions|Apply gender-responsive task allocation criteria when assigning|Examine the environmental impact of e-waste/);
  assert.doesNotMatch(prompt, /in an assessment or resource cell must be marked AI|AI-tool use in an assessment or resource cell is AI content/);
});

function defaultAnnotationModules() {
  return defaultAnnotationDimensions();
}

test("two clauses carrying different dimensions in one field both get marks, non-overlapping", async () => {
  const docs = contents();
  docs.learning_plan = [{
    content: "<p>Introduction to Gender and Development (GAD), Gender Equality, Diversity, and Inclusion (GEDI), and responsible AI use in computing practice</p>",
    outcomes: "<p>Explain why inclusive design matters.</p>",
    assessment: "<p>Similarity reports from Turnitin are reviewed for academic integrity.</p>",
    resources: "<p>Turnitin Software</p>",
  }];
  const callModel = async (fields) => ({
    fields: fields.map(entry => {
      const text = (entry.nodes ?? []).map(node => node.text ?? "").join(" ");
      if (text.includes("Gender and Development (GAD)")) {
        return { id: entry.id, annotations: [
          { key: "gad", quote: "Gender and Development (GAD), Gender Equality, Diversity, and Inclusion (GEDI)" },
          { key: "ai", quote: "responsible AI use in computing practice" },
        ] };
      }
      return { id: entry.id, annotations: [] };
    }),
  });
  const result = await mapDocumentAnnotations(docs, STRUCTURE, {
    dimensions: defaultAnnotationDimensions(),
    programId: "prog_clause_scoped",
    callModel,
  });
  const cell = result.contents.learning_plan[0].content;
  assert.match(cell, /<span data-annotation="gad">Gender and Development \(GAD\), Gender Equality, Diversity, and Inclusion \(GEDI\)<\/span>/);
  assert.match(cell, /<span data-annotation="ai">responsible AI use in computing practice<\/span>/);
  assert.equal(cell.split("responsible AI use in computing practice").length - 1, 1, "the AI quote is marked once, not duplicated");
});

test("a single-clause quote is accepted as-is in one pass", async () => {
  const docs = contents();
  docs.learning_plan = [{
    content: "<p>Weekly topic.</p>",
    outcomes: "<p>Apply gender-responsive practice in group work.</p>",
    assessment: "<p>Written examination.</p>",
    resources: "<p>Handout</p>",
  }];
  let calls = 0;
  const callModel = async (fields) => {
    calls += 1;
    return {
      fields: fields.map(entry => {
        const text = (entry.nodes ?? []).map(node => node.text ?? "").join(" ");
        return text.includes("gender-responsive practice")
          ? { id: entry.id, annotations: [{ key: "gad", quote: "gender-responsive practice" }] }
          : { id: entry.id, annotations: [] };
      }),
    };
  };
  const result = await mapDocumentAnnotations(docs, STRUCTURE, {
    dimensions: defaultAnnotationDimensions(),
    programId: "prog_single_clause",
    callModel,
  });
  assert.match(result.contents.learning_plan[0].outcomes, /<span data-annotation="gad">gender-responsive practice<\/span>/);
  assert.equal(calls, 1, "exactly one model call for a single-clause quote");
});

test("carry-forward re-marks a surviving quote on rewrite and drops a removed one", () => {
  const baseline = {
    learning_plan: [{
      content: "<p><span data-annotation=\"gad\">Apply gender-responsive criteria when assigning roles</span> in teams. <span data-annotation=\"sdg\">(4) Quality Education</span></p>",
      outcomes: "<p>Explain why inclusive design matters.</p>",
    }],
  };
  const next = {
    learning_plan: [{
      content: "<p>Apply gender-responsive criteria when assigning roles in rotating teams.</p>",
      outcomes: "<p>Explain why inclusive design matters.</p>",
    }],
  };
  carryForwardSpans(baseline, next, STRUCTURE);
  const cell = next.learning_plan[0].content;
  assert.match(cell, /<span data-annotation="gad">Apply gender-responsive criteria when assigning roles<\/span>/,
    "a span whose quoted text survives the rewrite is re-marked");
  assert.doesNotMatch(cell, /data-annotation="sdg"/, "a span whose quoted text is gone is not resurrected stale");
  assert.equal(next.learning_plan[0].outcomes, baseline.learning_plan[0].outcomes, "an unchanged cell stays byte-identical");
});

test("carry-forward decodes nested markup and numeric entities via the parser reader", () => {
  const baseline = {
    learning_plan: [{
      content: "<p><span data-annotation=\"gad\">Apply <strong>gender-responsive</strong> criteria&#x2019;s roles</span> in teams.</p>",
      outcomes: "<p>Explain why inclusive design matters.</p>",
    }],
  };
  const next = {
    learning_plan: [{
      content: "<p>Apply gender-responsive criteria’s roles in rotating teams.</p>",
      outcomes: "<p>Explain why inclusive design matters.</p>",
    }],
  };
  carryForwardSpans(baseline, next, STRUCTURE);
  assert.match(next.learning_plan[0].content,
    /<span data-annotation="gad">Apply gender-responsive criteria’s roles<\/span>/,
    "nested <strong> flattened and &#x2019; decoded, quote matches the rewritten text");
});

test("carry-forward preserves a custom configured key, not only the built-in three", () => {
  const baseline = {
    learning_plan: [{
      content: "<p><span data-annotation=\"dei\">Apply inclusive criteria when forming teams</span> in labs.</p>",
      outcomes: "<p>Explain why inclusive design matters.</p>",
    }],
  };
  const next = {
    learning_plan: [{
      content: "<p>Apply inclusive criteria when forming teams in rotating labs.</p>",
      outcomes: "<p>Explain why inclusive design matters.</p>",
    }],
  };
  carryForwardSpans(baseline, next, STRUCTURE);
  assert.match(next.learning_plan[0].content,
    /<span data-annotation="dei">Apply inclusive criteria when forming teams<\/span>/,
    "the custom span is re-marked when its quote survives the rewrite");
});

test("carry-forward ignores an unclosed baseline span instead of swallowing the cell", () => {
  const baseline = {
    learning_plan: [{
      content: "<p>Before <span data-annotation=\"gad\">never closed text here",
      outcomes: "<p>Explain why inclusive design matters.</p>",
    }],
  };
  const next = {
    learning_plan: [{
      content: "<p>Before never closed text here in teams.</p>",
      outcomes: "<p>Explain why inclusive design matters.</p>",
    }],
  };
  carryForwardSpans(baseline, next, STRUCTURE);
  assert.equal(next.learning_plan[0].content, "<p>Before never closed text here in teams.</p>");
});

test("the public render strips unresolved placeholders and keeps real brackets", () => {
  const stored = {
    course_description: "<p>Gender-responsive design [WEEK] and [DETAILS]</p>",
    course_outcomes: [{ outcome: "<p>[COURSE OUTCOMES]</p>", code: "<p>[CODE]</p>" }],
    references: ["[1] Santos, M. (2020). [sic]"],
  };
  const { contents: cleaned, removed } = stripUnresolvedPlaceholders(stored);
  assert.equal(removed, 4);
  assert.equal(cleaned.course_description, "<p>Gender-responsive design  and </p>");
  assert.equal(cleaned.course_outcomes[0].outcome, "<p></p>");
  assert.deepEqual(cleaned.references, ["[1] Santos, M. (2020). [sic]"]);
});

test("DOCX downloads are named after the course, not the template", () => {
  const name = descriptiveDocxFilename({
    course_code: "<p>CCS 401</p>",
    course_title: "<p>Capstone Project 2</p>",
  }, "CCS_official_test_mappings");
  assert.equal(name, "CCS 401 - Capstone Project 2.docx");
  assert.equal(descriptiveDocxFilename({}, "CCS_official"), "CCS_official.docx");
});

test("spans written by the AI pass survive normalization and the stored row", async () => {
  const { normalizeProgramPoCoContents } = require(path.join(SRC, "modules/templates"));
  const structure = {
    variables: [{ name: "course_description" }],
    loops: [{
      name: "learning_plan",
      semantic: { role: "learning_plan", confirmed: true },
      fields: [{
        name: "content", valueSource: "user",
        semantic: { confirmed: true, role: "learning_content", id: "f_content" },
      }],
    }],
  };
  const stored = {
    course_description: "<p>Students examine gender-responsive design and AI ethics.</p>",
    learning_plan: [{ content: "<p>Week 1 covers gender and development.</p>" }],
  };
  const stub = modelReturning("gender and development");
  const pass = await mapDocumentAnnotations(stored, structure, {
    dimensions: defaultAnnotationDimensions(),
    programId: "prog_persist",
    contentKey: "persist",
    callModel: stub.callModel,
  });
  assert.ok(pass.mappings.length > 0, "the pass applied at least one mark");

  // The save path normalizes contents before writing; the mark must survive it.
  const normalized = normalizeProgramPoCoContents(pass.contents, structure);
  // Then it is written as JSON and read back, exactly like the stored column.
  const row = JSON.parse(JSON.stringify(normalized));
  const spans = (JSON.stringify(row).match(/data-annotation/g) ?? []).length;
  assert.equal(spans, pass.mappings.reduce((total, mapping) => total + (mapping.annotations?.length ?? 0), 0));
  assert.match(row.learning_plan[0].content, /data-annotation="gad"/);
});

test("identity, date and references fields are never annotatable", () => {
  const { isAnnotationEligibleTemplateField } = require("@syllabus-system/shared");
  const structure = {
    variables: [
      { name: "dean_name", label: "Dean" },
      { name: "chair_name", label: "Program Chair" },
      { name: "program_name", label: "Program" },
      { name: "signature_date", label: "Date signed" },
      { name: "sign_date" },
      { name: "approval_date" },
      { name: "course_description", label: "Course description" },
      { name: "name_the_concept", label: "Name the concept" },
    ],
    loops: [{
      name: "learning_plan",
      valueSource: "user",
      fields: [
        { name: "content", label: "Learning content" },
        { name: "references", label: "References", semantic: { role: "references" } },
      ],
    }],
  };
  const refused = structure.variables
    .filter(variable => ["dean_name", "chair_name", "program_name", "signature_date", "sign_date", "approval_date"].includes(variable.name))
    .filter(variable => isAnnotationEligibleTemplateField(variable));
  assert.deepEqual(refused, [], "name/date/signature fields are refused");

  const references = structure.loops[0].fields.find(field => field.name === "references");
  assert.equal(isAnnotationEligibleTemplateField(references, structure.loops[0]), false, "a references column is refused");

  const prose = structure.variables.find(variable => variable.name === "course_description");
  assert.equal(isAnnotationEligibleTemplateField(prose), true, "normal prose stays eligible");
  // Token matching, not substring: "name the concept" is prose, "dean_name" is not.
  const concept = structure.variables.find(variable => variable.name === "name_the_concept");
  assert.equal(isAnnotationEligibleTemplateField(concept), true, "a prose key containing 'name' still works");
});

test("a locked program_indicator keeps its annotation through the save prefill", () => {
  const { prefillSelectedProgramOutcomesInContents } = require(path.join(SRC, "modules/templates/structure/program-outcomes"));
  const structure = {
    variables: [],
    loops: [{
      name: "program_outcomes",
      valueSource: "program",
      fields: [
        { name: "program_outcomes", binding: "program_outcomes", locked: true },
        { name: "program_indicator", locked: true },
      ],
    }],
  };
  const selected = [{ code: "PO1", text: "Apply computing knowledge responsibly", indicators: ["Demonstrate inclusive design practices"] }];
  const contents = {
    program_outcomes: [{
      program_outcomes: "<p>PO1: Apply computing knowledge responsibly</p>",
      program_indicator: '<p>Demonstrate <span data-annotation="gad">inclusive design</span> practices</p>',
    }],
  };
  const prefilled = prefillSelectedProgramOutcomesInContents(contents, structure, selected, {});
  const row = prefilled.program_outcomes[0];
  const serialized = JSON.stringify(row);
  assert.match(serialized, /data-annotation/, "the locked indicator keeps its mark");
});

test("an annotation span never changes the citation topic contract", () => {
  const { removeTopicSdgAnnotation, removeMarkedSdgAnnotation } = require("@syllabus-system/shared");
  const plain = "<p>Design accessible interfaces</p>";
  const annotated = '<p><span data-annotation="sdg">Design accessible interfaces</span></p>';
  const withFocus = '<p>Design accessible interfaces<span data-sdg-focus="4">4</span></p>';
  const both = '<p><span data-annotation="ai">Design</span> accessible <span data-annotation="gad">interfaces</span><span data-sdg-focus="4">4</span></p>';

  assert.equal(removeTopicSdgAnnotation(annotated), plain, "the SDG wrapper is presentational");
  assert.equal(removeTopicSdgAnnotation(withFocus), plain, "the SDG marker is still dropped");
  // Rebuild path: GAD/AI highlights survive an SDG re-map; only SDG goes.
  assert.equal(removeTopicSdgAnnotation(both), '<p><span data-annotation="ai">Design</span> accessible <span data-annotation="gad">interfaces</span></p>', "remap keeps GAD/AI spans");
  // The guard compares through the strip-all normalizer, so the plan snapshot
  // and the annotated rows compare equal instead of throwing the 422.
  assert.equal(removeMarkedSdgAnnotation(both), plain, "both wrappers are neutralised together for comparison");
  assert.equal(removeMarkedSdgAnnotation(annotated), removeMarkedSdgAnnotation(plain.replace("<p>", "<p>")));
});

test("the citation guard accepts a topic row carrying annotation spans", () => {
  const { assertTopicRequirementsCurrent, buildTopicRequirements } = require(path.join(SRC, "modules/ai/references/plan-topics"));
  const columns = { topicField: "content", weekField: "week", renderFields: [] };
  const plainTopic = "<p>Design accessible interfaces</p>";
  const rows = [{ _rowId: "r1", week: "1", content: plainTopic }];
  // Build the requirements the way the planner does, then annotate the row.
  const requirements = buildTopicRequirements(rows, columns);
  // What the annotation pass leaves behind on the same row.
  const annotatedRows = [{
    ...rows[0],
    content: '<p><span data-annotation="gad">Design accessible interfaces</span><span data-sdg-focus="4">4</span></p>',
  }];
  assert.doesNotThrow(() => assertTopicRequirementsCurrent(requirements, rows, columns));
  assert.doesNotThrow(
    () => assertTopicRequirementsCurrent(requirements, annotatedRows, columns),
    "annotation markup must never trip the 422",
  );
});

test("the guard reports which comparison drifted", () => {
  const { assertTopicRequirementsCurrent, buildTopicRequirements } = require(path.join(SRC, "modules/ai/references/plan-topics"));
  const columns = { topicField: "content", weekField: "week", renderFields: [] };
  const rows = [{ _rowId: "r1", week: "1", content: "<p>Design accessible interfaces</p>" }];
  const requirements = buildTopicRequirements(rows, columns);
  // The blank-cell repair pass rewrites the week label after planning.
  const mutated = [{ ...rows[0], week: "1 (moved)" }];
  let failure;
  try {
    assertTopicRequirementsCurrent(requirements, mutated, columns);
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, "the guard still refuses the drift");
  assert.equal(failure.status, 422);
  assert.equal(failure.message.includes("Regenerate the linked sections"), true, "the user-facing message is unchanged");
  // rowContext is diffed field by field, so the drifted key is named exactly.
  assert.equal(failure.data.topicGuard.check, "rowContext");
  assert.equal(failure.data.topicGuard.rowIndex, 0);
  assert.equal(failure.data.topicGuard.key, "week");
  assert.equal(failure.data.topicGuard.index, 1, "index of the first differing character");
  assert.ok(failure.data.topicGuard.actual.includes("1 (moved)"), "live context is included");
  assert.ok(failure.data.topicGuard.expected.length <= 160, "context stays truncated");
});

test("an annotation span in a plan column never trips the citation guard", () => {
  const { assertTopicRequirementsCurrent, buildTopicRequirements } = require(path.join(SRC, "modules/ai/references/plan-topics"));
  const columns = { topicField: "content", weekField: "week", renderFields: [] };
  const rows = [{
    _rowId: "r9",
    week: "10",
    content: "<p>Automated systems</p>",
    desired_learning_outcomes: "<p>Describe the role of automated systems</p>",
  }];
  const requirements = buildTopicRequirements(rows, columns);
  // The annotation pass marks a NON-topic column after planning.
  const annotated = [{
    ...rows[0],
    desired_learning_outcomes: '<p><span data-annotation="ai">Describe the role of automated systems</span></p>',
  }];
  assert.doesNotThrow(
    () => assertTopicRequirementsCurrent(requirements, annotated, columns),
    "annotation markup in any context column is presentational",
  );
  // The same row with plain text is equally current.
  assert.doesNotThrow(() => assertTopicRequirementsCurrent(requirements, rows, columns));
});

test("rubric, TLA, assessment, time-frame and CARE units are never annotatable", () => {
  const { isAnnotationEligibleTemplateField } = require("@syllabus-system/shared");
  const plain = { name: "content", label: "Learning content" };
  assert.equal(isAnnotationEligibleTemplateField(plain), true, "prose stays eligible");
  for (const role of ["learning_activity", "assessment", "week_range", "care_week_flag", "rubric"]) {
    assert.equal(
      isAnnotationEligibleTemplateField({ name: "cell", semantic: { role } }),
      false,
      `${role} is excluded`,
    );
  }
  assert.equal(
    isAnnotationEligibleTemplateField({ name: "criterion" }, { semantic: { role: "rubric" } }),
    false,
    "a rubric loop is excluded",
  );
  assert.equal(
    isAnnotationEligibleTemplateField({ name: "criteria" }, { semantic: { role: "course_outcomes" } }),
    true,
    "a prose loop is still eligible",
  );
});

test("a gender reference is marked and a rubric sentence is not", async () => {
  const structure = {
    variables: [{ name: "suggested_additional_references", semantic: { role: "references" } }],
    loops: [{
      name: "rubric",
      semantic: { role: "rubric" },
      fields: [{ name: "criterion", semantic: { role: "rubric" } }],
    }],
  };
  const contents = {
    suggested_additional_references: "<p>PCW-DepEd-CHED-TESDA JMC 2025-03 on gender-responsive teaching.</p>",
    rubric: [{ criterion: "<p>Demonstrates ethical, inclusive and gender-responsive analysis.</p>" }],
  };
  const calls = [];
  const callModel = async fields => {
    calls.push(fields);
    return { fields: fields.map(entry => ({
      id: entry.id,
      annotations: entry.field === "suggested_additional_references"
        ? [{ key: "gad", quote: "gender-responsive teaching" }]
        : [],
    })) };
  };
  const result = await mapDocumentAnnotations(contents, structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "gad-reference",
    callModel,
  });
  assert.match(result.contents.suggested_additional_references, /data-annotation="gad">gender-responsive teaching/);
  assert.equal(JSON.stringify(result.contents.rubric).includes("data-annotation"), false, "rubric cells stay clean");
  assert.equal(calls.flat().some(entry => entry.section === "rubric"), false, "the rubric never reaches the model");
});

test("the generation policy carries the CHED orientation opener, conditional outcome clauses and bad/good pair", () => {
  const { buildAppendPrompt } = require(path.join(SRC, "modules/ai/generation/delta-prompts"));
  const loop = {
    name: "learning_plan",
    semantic: { role: "learning_plan", confirmed: true },
    fields: [{ name: "content" }, { name: "desired_learning_outcomes" }],
  };
  // No evidence inputs at all: policy is unconditional by design (CHED memo).
  const prompt = buildAppendPrompt({
    targetSection: "V. Learning Plan",
    loop,
    minimumAdditions: 3,
    constraints: {},
    course: { description: "Professional practice in computing: workflows, teamwork and communication." },
  });
  assert.match(prompt, /Introduction to Gender and Development \(GAD\), Gender Equality, Diversity, and Inclusion \(GEDI\), and responsible AI use/);
  assert.match(prompt, /single course outcome and single course indicator serving that program outcome/);
  assert.match(prompt, /When no selected program outcome covers those topics, add neither clause/);
  assert.match(prompt, /Only when a selected program outcome covers/);
  assert.doesNotMatch(prompt, /Give at least one course outcome/);
  assert.doesNotMatch(prompt, /program indicator/);
  assert.match(prompt, /responsible-AI-use clause \(responsible use of artificial intelligence in this field\)/);
  // Mandated-clause exception: institutional boilerplate, the one allowed
  // exception to rules 4/5, carried as the requirement — never a trailing
  // participle on a generic integration outcome (measured CO12 failure).
  assert.match(prompt, /ONE allowed exception to rules 4 and 5/);
  assert.match(prompt, /bad: "Integrate statistical results into the user environment effectively, observing ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field\."; good: "Apply ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field when reporting statistics about people\."/);
  assert.match(prompt, /other than the single mandated course-outcome and course-indicator clause in rule 2/);
  // Containment: dimension prose outside orientation + the mandated clauses
  // only where the cell's own content genuinely contains it.
  assert.match(prompt, /Institutional dimension prose is seeded in the orientation week row and, when a selected program outcome covers those topics, in the one mandated course-outcome and course-indicator clause, and may also appear where a cell's own content genuinely carries it — activity weeks, derived alignment rows quoting the mandated clause, and institutional citations/);
  // A cell restating the mandated clause copies both canonical texts
  // verbatim — shortened/reworded variants (measured paraphrase dropping
  // "in this field") produce over-broad annotation spans downstream.
  assert.match(prompt, /A cell that restates the mandated clause — for example a learning-plan desired-learning-outcomes cell — must copy both canonical texts verbatim \("ethical, inclusive and gender-responsive practice" and "responsible use of artificial intelligence in this field"\), never a shortened or reworded variant; a cell that cannot carry the full clause carries no clause at all\./);
  assert.doesNotMatch(prompt, /belongs only in the orientation week row/);
  // Intent + scoped bad/good pair: specificity tied to the week's own topic
  // condition, never a named week carrying a copyable dimension sentence.
  assert.match(prompt, /carry each dimension only where the week's content genuinely supports it/);
  assert.match(prompt, /never add a dimension to a topic to justify an outcome/);
  assert.match(prompt, /must not claim a dimension in its outcome that its topic does not support/);
  assert.match(prompt, /bad: "Describe how task allocation can accommodate diverse team capacities\."; good: "In a week whose topic is teamwork, apply gender-responsive task allocation criteria when assigning roles in the team project\."/);
  assert.doesNotMatch(prompt, /Week 13 team project/);
  // Integration/review weeks restate only — removing this rule must fail here.
  assert.match(prompt, /An integration, review or consolidation week \(for example "Integration of Weeks 11-17"\) restates and consolidates only; it never introduces a new dimension sentence/);
  assert.match(prompt, /Weeks that host an actual activity — teamwork, ethics, capstone, practicum — may carry a dimension when the sentence names that week's real topic/);
  assert.doesNotMatch(prompt, /at least five spaced|at least four shaped/);
  assert.match(prompt, /never invent a citation/);

  // Append path: a new course-outcomes row stating a dimension requirement
  // copies both canonical texts verbatim (no shortened/reworded variant);
  // the scoped line does not ride on non-outcomes appends.
  const outcomesAppendPrompt = buildAppendPrompt({
    targetSection: "III. Course Outcomes",
    loop: {
      name: "course_outcomes",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [{ name: "course_outcome" }, { name: "course_indicator" }],
    },
    constraints: {},
    course: { description: "Professional practice in computing." },
  });
  assert.match(outcomesAppendPrompt, /If a new row states an institutional dimension requirement, copy both canonical clause texts verbatim \("ethical, inclusive and gender-responsive practice" and "responsible use of artificial intelligence in this field"\) — never a shortened, reworded or punctuation-varied variant\./);
  assert.match(outcomesAppendPrompt, /live in exactly one course outcome and one course indicator, so carry them in an appended row only when that row's own subject requires it/);
  assert.doesNotMatch(prompt, /carry them in an appended row only when/, "scoped requirement does not ride on learning-plan appends");
});


test("a rubric table inside a normal assessment column is never annotated", async () => {
  // Real shape: course_assessment_measures is an ordinary rich-text variable
  // holding "MIDTERM PROJECT RUBRIC: PARTIAL INDEX AND ABSTRACT SET".
  const structure = {
    variables: [{ name: "course_assessment_measures", label: "Course assessment measures" }],
    loops: [],
  };
  const contents = {
    course_assessment_measures: [
      "<p>MIDTERM PROJECT RUBRIC: PARTIAL INDEX AND ABSTRACT SET</p>",
      "<table><tr><td>Demonstrates ethical, inclusive and gender-responsive analysis.</td></tr></table>",
    ].join(""),
  };
  const calls = [];
  const callModel = async fields => {
    calls.push(fields);
    return { fields: fields.map(entry => ({ id: entry.id, annotations: [{ key: "gad", quote: "gender-responsive analysis" }] })) };
  };
  const result = await mapDocumentAnnotations(contents, structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "rubric-in-column",
    callModel,
  });
  assert.equal(JSON.stringify(result.contents).includes("data-annotation"), false, "no rubric cell is marked");
  assert.equal(calls.length, 0, "the rubric column never reaches the model");
});

test("a resources cell that merely mentions a rubric stays annotatable", async () => {
  // Real shape: learning_plan[].resources_materials lists "Exhibit presentation
  // rubric" next to tool names. That is not a rubric block, so AI tool marks
  // must still be possible there.
  const structure = {
    variables: [],
    loops: [{ name: "learning_plan", fields: [{ name: "resources_materials" }] }],
  };
  const contents = {
    learning_plan: [
      { resources_materials: "<p>Exhibit presentation rubric</p><p>Learning Management System (LeOnS)</p>" },
    ],
  };
  const calls = [];
  const callModel = async fields => {
    calls.push(fields);
    return {
      fields: fields.map(entry => ({
        id: entry.id,
        annotations: [{ key: "ai", quote: "Learning Management System (LeOnS)" }],
      })),
    };
  };
  const result = await mapDocumentAnnotations(contents, structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "rubric-mention-only",
    callModel,
  });
  assert.equal(calls.length, 1, "the resources cell reaches the model");
  assert.match(
    result.contents.learning_plan[0].resources_materials,
    /<span data-annotation="ai">Learning Management System \(LeOnS\)<\/span>/,
  );
  assert.equal(
    /data-annotation="[a-z]+">Exhibit presentation rubric/.test(result.contents.learning_plan[0].resources_materials),
    false,
    "the rubric mention itself is not marked",
  );
});

// Round 21 gap 2: mandated-clause coverage cross-check. A course_outcome
// cell carrying both mandated clauses gets exactly one annotation re-ask
// when a dimension has no span; a second miss emits one informational
// event and attaches nothing.
test("round 21: mandated clause without a span gets exactly one annotation re-ask; a second miss emits one event and attaches nothing", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes", valueSource: "user",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [
        { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
        { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
      ],
    }],
  };
  const docs = () => ({
    course_outcomes: [{
      course_outcome: "<p>Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.</p>",
      course_indicator: "<p>Summaries are presented clearly and sourced honestly.</p>",
    }],
  });
  function sequenceStub(perCall) {
    const calls = [];
    return {
      calls,
      async callModel(fields) {
        const callIndex = calls.push(fields) - 1;
        const annotationsFor = perCall[Math.min(callIndex, perCall.length - 1)] ?? {};
        return {
          fields: fields.map(entry => ({
            id: entry.id,
            annotations: annotationsFor[entry.field] ?? [],
          })),
        };
      },
    };
  }

  const repairedStub = sequenceStub([
    { course_outcome: [{ key: "ai", quote: "responsible use of artificial intelligence" }] },
    { course_outcome: [{ key: "gad", quote: "gender-responsive" }] },
  ]);
  const repairedEvents = [];
  const repaired = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "round21-coverage-repaired",
    callModel: repairedStub.callModel,
    mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" },
    onEvent: (type, message) => repairedEvents.push({ type, message }),
  });
  assert.equal(repairedStub.calls.length, 2, "round 21: exactly one annotation re-ask for the unspanned clause");
  assert.equal(repairedEvents.filter(e => e.type === "policy_clause_unmarked").length, 0, "round 21: no unmarked event after a successful re-ask");
  assert.match(repaired.contents.course_outcomes[0].course_outcome, /<span data-annotation="gad">gender-responsive<\/span>/);
  assert.match(repaired.contents.course_outcomes[0].course_outcome, /<span data-annotation="ai">responsible use of artificial intelligence<\/span>/);

  const missedStub = sequenceStub([
    { course_outcome: [{ key: "ai", quote: "responsible use of artificial intelligence" }] },
    { course_outcome: [] },
  ]);
  const missedEvents = [];
  const missed = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "round21-coverage-missed",
    callModel: missedStub.callModel,
    mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" },
    onEvent: (type, message) => missedEvents.push({ type, message }),
  });
  assert.equal(missedStub.calls.length, 2, "round 21: one re-ask, never a loop");
  const unmarked = missedEvents.filter(e => e.type === "policy_clause_unmarked");
  assert.equal(unmarked.length, 1, "round 21: exactly one informational event for the still-unmarked dimension");
  assert.match(unmarked[0].message, /\bgad\b/);
  assert.match(unmarked[0].message, /course_outcomes\.course_outcome/);
  assert.match(missed.contents.course_outcomes[0].course_outcome, /<span data-annotation="ai">responsible use of artificial intelligence<\/span>/);
  assert.doesNotMatch(missed.contents.course_outcomes[0].course_outcome, /data-annotation="gad"/, "round 21: nothing is attached deterministically for a second miss");

  const coveredStub = sequenceStub([
    { course_outcome: [
      { key: "gad", quote: "gender-responsive" },
      { key: "ai", quote: "responsible use of artificial intelligence" },
    ] },
  ]);
  const coveredEvents = [];
  await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "round21-coverage-covered",
    callModel: coveredStub.callModel,
    mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" },
    onEvent: (type, message) => coveredEvents.push({ type, message }),
  });
  assert.equal(coveredStub.calls.length, 1, "round 21: covered clauses need no re-ask");
  assert.equal(coveredEvents.filter(e => e.type === "policy_clause_unmarked").length, 0);
});

// Round 22: quote resolution is whitespace/entity tolerant. A cell with
// &nbsp; and a double space must not lose a span whose visible text
// survives (the coverage merge re-applies parsed span quotes against the
// source text), and a genuinely missing span still gets its one re-ask.
test("round 22: spans over &nbsp; and double spaces survive the coverage merge; a genuinely missing span still re-asks once", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes", valueSource: "user",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [
        { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
        { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
      ],
    }],
  };
  const docs = () => ({
    course_outcomes: [{
      course_outcome: "<p>Demonstrate ethical, inclusive and gender-responsive&nbsp;practice  and responsible use of artificial intelligence in this field.</p>",
      course_indicator: "<p>Summaries are presented clearly and sourced honestly.</p>",
    }],
  });
  function sequenceStub(perCall) {
    const calls = [];
    return {
      calls,
      async callModel(fields) {
        const callIndex = calls.push(fields) - 1;
        const annotationsFor = perCall[Math.min(callIndex, perCall.length - 1)] ?? {};
        return {
          fields: fields.map(entry => ({
            id: entry.id,
            annotations: annotationsFor[entry.field] ?? [],
          })),
        };
      },
    };
  }

  const survivingStub = sequenceStub([
    { course_outcome: [
      { key: "gad", quote: "gender-responsive practice" },
      { key: "ai", quote: "responsible use of artificial intelligence" },
    ] },
  ]);
  const survivingEvents = [];
  const surviving = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "round22-nbsp-survives",
    mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" },
    callModel: survivingStub.callModel,
    onEvent: (type, message) => survivingEvents.push({ type, message }),
  });
  assert.equal(survivingStub.calls.length, 1, "round 22: existing spans recognised as covering — no re-ask");
  assert.equal(survivingEvents.filter(e => e.type === "policy_clause_unmarked").length, 0, "round 22: no unmarked event for a surviving span");
  assert.match(surviving.contents.course_outcomes[0].course_outcome, /<span data-annotation="gad">gender-responsive&nbsp;practice<\/span>/, "round 22: gad span preserved over the &nbsp;");
  assert.match(surviving.contents.course_outcomes[0].course_outcome, /<span data-annotation="ai">responsible use of artificial intelligence<\/span>/);

  const missingStub = sequenceStub([
    { course_outcome: [{ key: "ai", quote: "responsible use of artificial intelligence" }] },
    { course_outcome: [{ key: "gad", quote: "gender-responsive practice" }] },
  ]);
  const missingEvents = [];
  const missing = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "round22-nbsp-missing",
    mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" },
    callModel: missingStub.callModel,
    onEvent: (type, message) => missingEvents.push({ type, message }),
  });
  assert.equal(missingStub.calls.length, 2, "round 22: genuinely missing span still triggers exactly one re-ask");
  assert.equal(missingEvents.filter(e => e.type === "policy_clause_unmarked").length, 0, "round 22: re-ask resolved the &nbsp; quote — no unmarked event");
  assert.match(missing.contents.course_outcomes[0].course_outcome, /<span data-annotation="gad">gender-responsive&nbsp;practice<\/span>/);
  assert.match(missing.contents.course_outcomes[0].course_outcome, /<span data-annotation="ai">responsible use of artificial intelligence<\/span>/, "round 22: the merge preserved the existing ai span");
});

// Round 24 (memo §4.1): coverage is record-driven, not vocabulary-driven.
// The declared clause text is located by substring in the mandated rows; a
// dimension needs a span overlapping that located text. No record → the
// cross-check skips entirely.
test("round 24: coverage follows the mandate record — located clause without overlapping span re-asks once, no record skips, declared text absent from the cell does not fire", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes", valueSource: "user",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [
        { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
        { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
      ],
    }],
  };
  const docs = () => ({
    course_outcomes: [{
      course_outcome: "<p>Demonstrate ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field.</p>",
      course_indicator: "<p>Summaries are presented clearly and sourced honestly.</p>",
    }],
  });
  function sequenceStub(perCall) {
    const calls = [];
    return {
      calls,
      async callModel(fields) {
        const callIndex = calls.push(fields) - 1;
        const annotationsFor = perCall[Math.min(callIndex, perCall.length - 1)] ?? {};
        return {
          fields: fields.map(entry => ({
            id: entry.id,
            annotations: annotationsFor[entry.field] ?? [],
          })),
        };
      },
    };
  }
  const record = { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" };

  const withRecord = sequenceStub([
    { course_outcome: [{ key: "ai", quote: "responsible use of artificial intelligence" }] },
    { course_outcome: [{ key: "gad", quote: "gender-responsive practice" }] },
  ]);
  const withRecordEvents = [];
  const repaired = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "round24-record-reask",
    callModel: withRecord.callModel,
    mandatedClauses: record,
    onEvent: (type, message) => withRecordEvents.push({ type, message }),
  });
  assert.equal(withRecord.calls.length, 2, "round 24: located gad clause without overlapping span gets exactly one re-ask");
  assert.equal(withRecordEvents.filter(e => e.type === "policy_clause_unmarked").length, 0);
  assert.match(repaired.contents.course_outcomes[0].course_outcome, /<span data-annotation="gad">gender-responsive practice<\/span>/);

  const noRecord = sequenceStub([
    { course_outcome: [{ key: "ai", quote: "responsible use of artificial intelligence" }] },
  ]);
  const noRecordEvents = [];
  await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "round24-no-record",
    callModel: noRecord.callModel,
    onEvent: (type, message) => noRecordEvents.push({ type, message }),
  });
  assert.equal(noRecord.calls.length, 1, "round 24: no record for the run — coverage cross-check skipped, no re-ask");
  assert.equal(noRecordEvents.filter(e => e.type === "policy_clause_unmarked").length, 0, "round 24: no unmarked event without a record");

  const absentRecord = sequenceStub([
    { course_outcome: [{ key: "ai", quote: "responsible use of artificial intelligence" }] },
  ]);
  const absentEvents = [];
  await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "round24-record-absent",
    callModel: absentRecord.callModel,
    mandatedClauses: { gad: "inclusive excellence in every interaction", ai: record.ai },
    onEvent: (type, message) => absentEvents.push({ type, message }),
  });
  assert.equal(absentRecord.calls.length, 1, "round 24: declared gad text absent from the cell — substring locate fails, no re-ask despite unspanned gender wording");
  assert.equal(absentEvents.filter(e => e.type === "policy_clause_unmarked").length, 0);
});

// Exact canonical split (only deterministic split): a wide quote whose
// text contains both canonical clauses yields exactly the two canonical
// substrings as separate annotations — no refusal, no second model call.
test("canonical split: wide quote containing both canonical clauses yields two exact annotations", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes", valueSource: "user",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [
        { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
        { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
      ],
    }],
  };
  const wholeSentence = "Apply ethical, inclusive and gender-responsive practice and responsible use of artificial intelligence in this field when reporting statistics about people";
  const docs = () => ({
    course_outcomes: [{
      course_outcome: `<p>${wholeSentence}.</p>`,
      course_indicator: "<p>Summaries are presented clearly and sourced honestly.</p>",
    }],
  });
  const calls = [];
  const callModel = async (fields) => {
    const callIndex = calls.push(fields) - 1;
    const annotations = callIndex === 0
      ? { course_outcome: [{ key: "gad", quote: wholeSentence }] }
      : { course_outcome: [] };
    return { fields: fields.map(entry => ({ id: entry.id, annotations: annotations[entry.field] ?? [] })) };
  };
  const events = [];
  const result = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "canonical-split-wide-quote",
    callModel,
    mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" },
    onEvent: (type, message) => events.push({ type, message }),
  });
  assert.equal(calls.length, 1, "canonical split: no second model call for a wide quote");
  const cell = result.contents.course_outcomes[0].course_outcome;
  assert.match(cell, /<span data-annotation="gad">ethical, inclusive and gender-responsive practice<\/span>/, "canonical split: gad span is exactly the canonical gad substring");
  assert.match(cell, /<span data-annotation="ai">responsible use of artificial intelligence in this field<\/span>/, "canonical split: ai span is exactly the canonical ai substring");
  assert.doesNotMatch(cell, /data-annotation="sdg"/, "canonical split: no third dimension invented");
  assert.equal(events.filter(e => e.type === "policy_annotation_fallback").length, 0, "canonical split: no fallback event (no re-ask chain remains)");
});

// Wide quote with no canonical text inside is accepted as-is: ordinary
// words such as "equipment" no longer affect annotations at all (there
// is no keyword guard left to misfire on them).
test("wide quote without canonical text is accepted as-is; equipment does not affect annotations", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes", valueSource: "user",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [
        { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
        { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
      ],
    }],
  };
  const docs = () => ({
    course_outcomes: [{
      course_outcome: "<p>Check laboratory equipment and responsible AI use in the lab.</p>",
      course_indicator: "<p>Approve the equipment budget for responsible AI use in purchases.</p>",
    }],
  });
  const calls = [];
  const callModel = async (fields) => {
    calls.push(fields);
    return {
      fields: fields.map(entry => ({
        id: entry.id,
        annotations: entry.field === "course_outcome"
          ? [{ key: "ai", quote: "Check laboratory equipment and responsible AI use in the lab" }]
          : [{ key: "ai", quote: "Approve the equipment budget for responsible AI use in purchases" }],
      })),
    };
  };
  const events = [];
  const result = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "wide-quote-equipment",
    callModel,
    mandatedClauses: { gad: "ethical, inclusive and gender-responsive practice", ai: "responsible use of artificial intelligence in this field" },
    onEvent: (type, message) => events.push({ type, message }),
  });
  assert.equal(calls.length, 1, "equipment: wide ai quotes accepted first pass, no second model call");
  assert.match(result.contents.course_outcomes[0].course_outcome, /<span data-annotation="ai">Check laboratory equipment and responsible AI use in the lab<\/span>/);
  assert.match(result.contents.course_outcomes[0].course_indicator, /<span data-annotation="ai">Approve the equipment budget for responsible AI use in purchases<\/span>/);
  assert.doesNotMatch(JSON.stringify(result.contents), /data-annotation="gad"/, "equipment: no gad span invented from equipment text");
  assert.equal(events.filter(e => e.type === "policy_annotation_fallback").length, 0);
});

test("REFINE splice: replacing all span text prunes the empty annotation span; kept text is unchanged", () => {
  const { applyRichtextEdits } = require(path.join(SRC, "modules/ai/generation/richtext-edit"));
  const { refineHtmlText } = require(path.join(SRC, "modules/ai/generation/html-adapters"));
  const html = '<p><span data-annotation="gad">text</span></p>';
  const authorization = { ranges: [{ nodeId: "text_0", findText: "text" }] };
  const emptied = applyRichtextEdits(html, authorization, { edits: [{ nodeId: "text_0", findText: "text", replaceText: "" }] });
  assert.equal(emptied, "<p></p>", "emptying the span text removes the span");
  const kept = applyRichtextEdits(html, authorization, { edits: [{ nodeId: "text_0", findText: "text", replaceText: "text" }] });
  assert.equal(kept, html, "a span that keeps its text is unchanged");
  assert.equal(refineHtmlText(html, "text", ""), "<p></p>", "refineHtmlText prunes the emptied span too");
  assert.equal(refineHtmlText(html, "text", "text"), html, "refineHtmlText leaves kept text unchanged");
});

test("batch reply fences: a fenced JSON reply parses and its annotations land", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes", valueSource: "user",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [
        { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
        { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
      ],
    }],
  };
  const docs = () => ({
    course_outcomes: [{
      course_outcome: "<p>Apply gender-responsive practice in group work.</p>",
      course_indicator: "<p>Summaries are presented clearly.</p>",
    }],
  });
  let calls = 0;
  const callModel = async (fields) => {
    calls += 1;
    const body = {
      fields: fields.map(entry => ({
        id: entry.id,
        annotations: entry.field === "course_outcome" ? [{ key: "gad", quote: "gender-responsive practice" }] : [],
      })),
    };
    return "```json\n" + JSON.stringify(body) + "\n```";
  };
  const result = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "fenced-batch-reply",
    callModel,
  });
  assert.equal(calls, 1, "fenced reply parses first try, no retry needed");
  assert.match(result.contents.course_outcomes[0].course_outcome, /<span data-annotation="gad">gender-responsive practice<\/span>/);
});

test("batch failure: a batch failing twice contributes nothing while a later batch still lands", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes", valueSource: "user",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [
        { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
      ],
    }],
  };
  const filler = " Additional course material covers weekly laboratory sessions and readings.".repeat(90);
  const docs = () => ({
    course_outcomes: [
      { course_outcome: `<p>FAILME gender-responsive practice in this course.${filler}</p>` },
      { course_outcome: `<p>gender-responsive practice in this course.${filler}</p>` },
    ],
  });
  const calls = [];
  const callModel = async (fields) => {
    calls.push(fields);
    if (JSON.stringify(fields).includes("FAILME")) throw new Error("model blew up");
    return {
      fields: fields.map(entry => ({
        id: entry.id,
        annotations: [{ key: "gad", quote: "gender-responsive practice" }],
      })),
    };
  };
  const result = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "batch-fail-twice",
    callModel,
  });
  assert.equal(calls.length, 3, "failed batch attempted twice, later batch once");
  assert.doesNotMatch(result.contents.course_outcomes[0].course_outcome, /data-annotation/, "failed batch contributes no spans");
  assert.match(result.contents.course_outcomes[1].course_outcome, /<span data-annotation="gad">gender-responsive practice<\/span>/, "later batch still lands");
  assert.ok(result.issues.some(issue => /model blew up/.test(issue)), "failure recorded in issues");
  assert.equal(result.mappings.length, 1, "only the later batch produced mappings");
});

test("section_rows proposal: the shipped citation cell is synced to its binding", async () => {
  const { finalizeScopedCitationGroups } = require(path.join(SRC, "modules/ai/generation/reference-postprocess"));
  const { composeCatalogCitation } = require(path.join(SRC, "modules/ai/references/catalog-format"));
  const { citationCellHash, catalogSourceFingerprint } = require(path.join(SRC, "modules/ai/references/topic-citation-bindings"));
  const { defaultCitationRequest } = require(path.join(SRC, "modules/ai/references/citation-policy"));
  const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");
  const bookLookup = require(path.join(SRC, "modules/book-lookup"));
  const plannerPath = require.resolve(path.join(SRC, "modules/ai/references/topic-citation-planner"));

  const base = { publisher: "Campus Press", publishYear: 2025, authors: [{ name: "Smith, Alice" }], sourceTags: ["CSPC_LIBRARY"] };
  const kept = { ...base, id: "kept1", title: "Kept Book", sourceUrls: ["https://library.example.org/?biblionumber=111"] };
  const dropped = { ...base, id: "drop1", title: "Dropped Book", sourceUrls: ["https://library.example.org/?biblionumber=222"] };
  const keptLine = composeCatalogCitation(kept);
  const droppedLine = composeCatalogCitation(dropped);
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const baseline = { references: "", learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: "" }] };
  const groups = [{ operation: "REGENERATE", targetSection: "learning_plan", authorization: { mode: "section_rows" },
    changes: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: `${keptLine}\n${droppedLine}` }] }];
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  bookLookup.resolveCatalogCandidates = async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) =>
    [kept, dropped].filter(book => citationTexts.some(line => composeCatalogCitation(book) === line) ||
      bookIds.includes(book.id) || citationIds.some(id => id === `b:${book.id}`));
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (rows) => {
      const keptMapping = { contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_001", rowIndex: 0,
        topicField: "topic", topicHash: "a".repeat(24), topicText: rows[0].topic, classification: "instructional",
        topics: [{ id: "t1", text: rows[0].topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: rows[0].topic }] }],
        sources: [{ kind: "catalog", sourceId: kept.id, bookId: kept.id, citationId: `b:${kept.id}`,
          title: kept.title, identityFingerprint: catalogSourceFingerprint(kept), role: "credited",
          campus: true, inBibliography: false }],
        evidence: [{ evidenceId: `e:${kept.id}`, sourceId: kept.id, basis: "catalog_title",
          contentHash: "c".repeat(64), text: kept.title, locator: null }],
        assignments: [{ componentId: "t1:c1", sourceId: kept.id, evidenceId: `e:${kept.id}`,
          basis: "catalog_title", method: "direct_phrase", quote: kept.title }],
        gaps: [], status: "complete", citationCellHash: citationCellHash(keptLine), renderedCitations: [keptLine],
        renderedCell: keptLine,
        policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
        retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false } };
      rows[0].refs = keptLine;
      return { mappings: [keptMapping], summary: {}, sourceRegistryText: rows[0].refs };
    },
  } };
  try {
    await finalizeScopedCitationGroups(groups, structuredClone(baseline), structure, {
      course: { title: "IT 1211" }, instruction: "Create a syllabus for ITEC 312", citationRequest: defaultCitationRequest(),
    });
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
  const mapping = groups[0].metadata.referenceMapping[0];
  assert.equal(groups[0].changes[0].refs, mapping.renderedCell, "shipped cell matches the binding it carries");
  assert.equal(citationCellHash(groups[0].changes[0].refs), mapping.citationCellHash);
});

test("intent-path guard rebinds lifted mappings after occupancy retention (§74)", () => {
  const { guardRegeneratedLearningPlanCells } = require(path.join(SRC, "modules/ai/ai.service"));
  const { citationCellHash } = require(path.join(SRC, "modules/ai/references/topic-citation-bindings"));
  const structure = { variables: [], loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", semantic: { role: "references", confirmed: true } },
  ] }] };
  const savedRefs = "Kept, Karen. 2024. A kept citation entry for networks. Campus Press.\nDropped, Dan. 2023. A dropped citation entry for systems. Campus Press.";
  const candidateRefs = "Dropped, Dan. 2023. A dropped citation entry for systems. Campus Press.\nDoe, Jane. 2024. A brand new supporting text entry. Academic Press.";
  const currentContents = { learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: savedRefs }] };
  const mapping = { rowIndex: 0, rowId: "row_001", renderedCell: candidateRefs, citationCellHash: citationCellHash(candidateRefs) };
  const groups = [{ operation: "REGENERATE", targetSection: "learning_plan",
    changes: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: candidateRefs }],
    metadata: { referenceMapping: [mapping] } }];
  guardRegeneratedLearningPlanCells({ groups, structure, currentContents,
    instruction: "Reword the Week 5-6 topic and refresh its references" });
  const shipped = groups[0].changes[0].refs;
  assert.match(shipped, /Kept, Karen\. 2024\./, "§79 retention restores the dropped saved line");
  assert.equal(mapping.renderedCell, shipped, "binding must describe the shipped cell, not the pre-guard candidate");
  assert.equal(mapping.citationCellHash, citationCellHash(shipped));
});

test("intent-path proposal applies after the guard rebind; a tampered cell still refuses (§74)", () => {
  const { guardRegeneratedLearningPlanCells } = require(path.join(SRC, "modules/ai/ai.service"));
  const { composeCatalogCitation } = require(path.join(SRC, "modules/ai/references/catalog-format"));
  const { citationCellHash, catalogSourceFingerprint } = require(path.join(SRC, "modules/ai/references/topic-citation-bindings"));
  const { topicSnapshotHash } = require(path.join(SRC, "modules/ai/references/plan-topics"));
  const { materializeCitationState } = require(path.join(SRC, "modules/ai/references/topic-citation-state"));
  const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");

  const base = { publisher: "Campus Press", publishYear: 2025, authors: [{ name: "Smith, Alice" }], sourceTags: ["CSPC_LIBRARY"] };
  const kept = { ...base, id: "kept1", title: "Kept Book", sourceUrls: ["https://library.example.org/?biblionumber=111"] };
  // Distinct author+year: citation-line identity is first-two-tokens+year,
  // so same-author/same-year fixtures would collide and mask retention.
  const dropped = { ...base, id: "drop1", title: "Dropped Book", authors: [{ name: "Doe, Jane" }], publishYear: 2024, sourceUrls: ["https://library.example.org/?biblionumber=222"] };
  const keptLine = composeCatalogCitation(kept);
  const droppedLine = composeCatalogCitation(dropped);
  const savedRefs = `${keptLine}\n${droppedLine}`;
  const candidateRefs = keptLine;
  const topic = "Network security";
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const baseline = { references: savedRefs, learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic, refs: savedRefs }] };
  const makeGroup = () => {
    const mapping = { contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "bibliography", rowId: "row_001", rowIndex: 0,
      topicField: "topic", topicHash: topicSnapshotHash(topic), topicText: topic, classification: "instructional",
      topics: [{ id: "t1", text: topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: topic }] }],
      sources: [{ kind: "catalog", sourceId: kept.id, bookId: kept.id, citationId: `b:${kept.id}`,
        title: kept.title, identityFingerprint: catalogSourceFingerprint(kept), role: "credited",
        campus: true, inBibliography: true }],
      evidence: [{ evidenceId: `e:${kept.id}`, sourceId: kept.id, basis: "catalog_title",
        contentHash: "c".repeat(64), text: kept.title, locator: null }],
      assignments: [{ componentId: "t1:c1", sourceId: kept.id, evidenceId: `e:${kept.id}`,
        basis: "catalog_title", method: "direct_phrase", quote: kept.title }],
      gaps: [], status: "complete", citationCellHash: citationCellHash(candidateRefs), renderedCitations: [keptLine],
      renderedCell: candidateRefs,
      policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
      retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false } };
    return [{ operation: "REGENERATE", targetSection: "learning_plan",
      changes: [{ _rowId: "row_001", week: "Weeks 5-6", topic, refs: candidateRefs }],
      metadata: { referenceMapping: [mapping] } }];
  };
  const accept = (groups) => {
    const contents = structuredClone(baseline);
    contents.learning_plan = structuredClone(groups[0].changes);
    return materializeCitationState(contents, groups, structure, structuredClone(baseline), null, {});
  };

  const applied = makeGroup();
  guardRegeneratedLearningPlanCells({ groups: applied, structure, currentContents: baseline,
    instruction: "Reword the Week 5-6 topic and refresh its references" });
  assert.match(applied[0].changes[0].refs, /Dropped Book/, "retention restored the dropped saved line");
  assert.equal(accept(applied).length, 1, "rebound binding applies");

  const tampered = makeGroup();
  guardRegeneratedLearningPlanCells({ groups: tampered, structure, currentContents: baseline,
    instruction: "Reword the Week 5-6 topic and refresh its references" });
  tampered[0].changes[0].refs += "\nTampered citation line.";
  assert.throws(() => accept(tampered), /selected citation cell differs from its binding/,
    "a genuinely stale binding still refuses");
});

test("fresh section_rows mapping hash is computed from the shipped cell", async () => {
  const { planSectionReferenceCitations } = require(path.join(SRC, "modules/ai/generation/reference-postprocess"));
  const { composeCatalogCitation } = require(path.join(SRC, "modules/ai/references/catalog-format"));
  const { citationCellHash, catalogSourceFingerprint, validateRowMapping } = require(path.join(SRC, "modules/ai/references/topic-citation-bindings"));
  const { defaultCitationRequest } = require(path.join(SRC, "modules/ai/references/citation-policy"));
  const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");
  const bookLookup = require(path.join(SRC, "modules/book-lookup"));
  const plannerPath = require.resolve(path.join(SRC, "modules/ai/references/topic-citation-planner"));

  const base = { publisher: "Campus Press", publishYear: 2025, authors: [{ name: "Smith, Alice" }], sourceTags: ["CSPC_LIBRARY"] };
  const kept = { ...base, id: "kept1", title: "Kept Book", sourceUrls: ["https://library.example.org/?biblionumber=111"] };
  const dropped = { ...base, id: "drop1", title: "Dropped Book", sourceUrls: ["https://library.example.org/?biblionumber=222"] };
  const keptLine = composeCatalogCitation(kept);
  const droppedLine = composeCatalogCitation(dropped);
  const shippedCell = `${keptLine}\n${droppedLine}`;
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  // Fresh row: no prior cell, no prior binding — retainDowngradedPriorSources
  // restores nothing, which is exactly the live fresh-generation shape.
  const currentContents = { references: "", learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: "" }] };
  const result = { references: "", learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: shippedCell }] };
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  bookLookup.resolveCatalogCandidates = async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) =>
    [kept, dropped].filter(book => citationTexts.some(line => composeCatalogCitation(book) === line) ||
      bookIds.includes(book.id) || citationIds.some(id => id === `b:${book.id}`));
  // Real planner shape: mapping carries renderedCitations + hash over their
  // join, and NO renderedCell.
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (rows) => {
      const mapping = { contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_001", rowIndex: 0,
        topicField: "topic", topicHash: "a".repeat(24), topicText: rows[0].topic, classification: "instructional",
        topics: [{ id: "t1", text: rows[0].topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: rows[0].topic }] }],
        sources: [{ kind: "catalog", sourceId: kept.id, bookId: kept.id, citationId: `b:${kept.id}`,
          title: kept.title, identityFingerprint: catalogSourceFingerprint(kept), role: "credited",
          campus: true, inBibliography: false }],
        evidence: [{ evidenceId: `e:${kept.id}`, sourceId: kept.id, basis: "catalog_title",
          contentHash: "c".repeat(64), text: kept.title, locator: null }],
        assignments: [{ componentId: "t1:c1", sourceId: kept.id, evidenceId: `e:${kept.id}`,
          basis: "catalog_title", method: "direct_phrase", quote: kept.title }],
        gaps: [], status: "complete", citationCellHash: citationCellHash(keptLine), renderedCitations: [keptLine],
        policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
        retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false } };
      return { mappings: [mapping], summary: {}, sourceRegistryText: rows[0].refs };
    },
  } };
  try {
    await planSectionReferenceCitations(result, structure, {
      course: { title: "IT 1211" }, instruction: "Create a syllabus for ITEC 312",
      citationRequest: defaultCitationRequest(), currentContents,
    });
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
  const shipped = result.learning_plan[0].refs;
  const mapping = result.learning_plan[0].referenceMapping;
  assert.ok(mapping, "fresh row carries a mapping");
  assert.equal(mapping.renderedCell, shipped, "binding renderedCell is the shipped cell");
  assert.equal(mapping.citationCellHash, citationCellHash(shipped), "hash is computed from the shipped cell");
  assert.equal(validateRowMapping(mapping).ok, true, "mapping validates against its own hash guard");
});

test("fresh persist: baseline-retained citation lines rebind the lifted mapping hash", async () => {
  const { persistFreshGenerationProposal } = require(path.join(SRC, "modules/ai/generation/fresh-generation-proposal"));
  const { composeCatalogCitation } = require(path.join(SRC, "modules/ai/references/catalog-format"));
  const { citationCellHash, catalogSourceFingerprint } = require(path.join(SRC, "modules/ai/references/topic-citation-bindings"));
  const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");
  const proposalService = require(path.join(SRC, "modules/ai/generation/proposal-service"));

  const base = { publisher: "Campus Press", publishYear: 2025, authors: [{ name: "Smith, Alice" }], sourceTags: ["CSPC_LIBRARY"] };
  const kept = { ...base, id: "kept1", title: "Kept Book", sourceUrls: ["https://library.example.org/?biblionumber=111"] };
  const savedLine = composeCatalogCitation({ ...base, id: "saved1", title: "Saved Book", publishYear: 2024, authors: [{ name: "Jones, Bob" }], sourceUrls: ["https://library.example.org/?biblionumber=333"] });
  const keptLine = composeCatalogCitation(kept);
  const structure = { variables: [], loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true },
    binding: "table_instruction", minRows: 1, fields: [
      { name: "week", binding: "week_range" },
      { name: "topic", binding: "learning_content" },
      { name: "row_type", binding: "care_week_flag" },
      { name: "references", binding: "references" },
    ] }] };
  // Baseline (saved draft) cites kept+saved; the generated candidate cites
  // only kept, and its planner-finalised mapping describes that cell. The
  // fresh-persist merge (§79) retains the saved line in the shipped cell —
  // the lifted binding must describe the merged cell, not the candidate.
  const baselineCell = `${keptLine}\n${savedLine}`;
  const currentContents = { learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", row_type: "normal", references: baselineCell }] };
  const mapping = { contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_001", rowIndex: 0,
    topicField: "topic", topicHash: "a".repeat(24), topicText: "Network security", classification: "instructional",
    topics: [{ id: "t1", text: "Network security", hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: "Network security" }] }],
    sources: [{ kind: "catalog", sourceId: kept.id, bookId: kept.id, citationId: `b:${kept.id}`,
      title: kept.title, identityFingerprint: catalogSourceFingerprint(kept), role: "credited",
      campus: true, inBibliography: false }],
    evidence: [{ evidenceId: `e:${kept.id}`, sourceId: kept.id, basis: "catalog_title",
      contentHash: "c".repeat(64), text: kept.title, locator: null }],
    assignments: [{ componentId: "t1:c1", sourceId: kept.id, evidenceId: `e:${kept.id}`,
      basis: "catalog_title", method: "direct_phrase", quote: kept.title }],
    gaps: [], status: "complete", citationCellHash: citationCellHash(keptLine), renderedCitations: [keptLine],
    renderedCell: keptLine,
    policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
    retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false } };
  const suggestion = { learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", row_type: "normal", references: keptLine, referenceMapping: mapping }] };
  const originals = { createProposal: proposalService.createProposal, validateProposal: proposalService.validateProposal, persistProposal: proposalService.persistProposal };
  proposalService.createProposal = (args) => ({ proposalId: "proposal_test", groups: args.groups, ...args });
  proposalService.validateProposal = () => ({ valid: true, errors: [] });
  proposalService.persistProposal = async (proposal) => proposal;
  try {
    const proposal = await persistFreshGenerationProposal({
      suggestion, structure, currentContents,
      instruction: "Create a syllabus for ITEC 312",
      syllabusId: "syl_test", actorId: "user_instructor",
    });
    const group = proposal.groups.find(entry => entry.targetSection === "learning_plan");
    assert.ok(group, "learning_plan group persisted");
    const lifted = group.metadata.referenceMapping[0];
    assert.equal(lifted.renderedCell, group.changes[0].references, "lifted binding renderedCell is the merged shipped cell");
    assert.equal(lifted.citationCellHash, citationCellHash(group.changes[0].references), "lifted hash is computed from the shipped cell");
    assert.ok(group.changes[0].references.includes(savedLine), "baseline line retained (§79) in the shipped cell");
  } finally {
    Object.assign(proposalService, originals);
  }
});

test("generation pass strips echoed annotation markup, sentence text byte-identical", async () => {
  const sentence = "Introduction to Gender and Development (GAD), Gender Equality, Diversity, and Inclusion (GEDI), and responsible AI use in information technology";
  const echoed = () => {
    const docs = contents();
    docs.learning_plan[0].content = `<p>Week 1: <span data-annotation="gad">${sentence}</span></p>`;
    return docs;
  };
  const emptyModel = { async callModel(fields) { return { fields: fields.map(entry => ({ id: entry.id, annotations: [] })) }; } };
  const dims = defaultAnnotationDimensions();

  const stripped = await mapDocumentAnnotations(echoed(), STRUCTURE, {
    dimensions: dims, programId: "prog_strip_generated", callModel: emptyModel.callModel,
    stripGeneratedAnnotationMarkup: true,
  });
  const cell = stripped.contents.learning_plan[0].content;
  assert.equal(cell, `<p>Week 1: ${sentence}</p>`, "echoed span unwrapped, sentence byte-identical");
  assert.equal(JSON.stringify(stripped.contents).includes("data-annotation"), false, "no annotation markup survives the generation pass input");

  const preserved = await mapDocumentAnnotations(echoed(), STRUCTURE, {
    dimensions: dims, programId: "prog_preserve_existing", callModel: emptyModel.callModel,
  });
  assert.ok(preserved.contents.learning_plan[0].content.includes('data-annotation="gad"'),
    "without the generation option, existing marks are preserved (annotate-draft path unchanged)");
});

test("stripGeneratedAnnotationMarkup: quoting variants, nested spans, non-annotation markup untouched", async () => {
  const docs = contents();
  docs.learning_plan[0].content =
    `<p><span data-annotation="gad">A</span> <span data-annotation='ai'>B</span> <span data-annotation=sdg>C</span> ` +
    `<span class="keep" data-annotation="gad">outer <span data-annotation="ai">inner</span> tail</span> ` +
    `<span class="keep">unchanged</span> <strong>bold</strong></p>`;
  const emptyModel = { async callModel(fields) { return { fields: fields.map(entry => ({ id: entry.id, annotations: [] })) }; } };
  const result = await mapDocumentAnnotations(docs, STRUCTURE, {
    dimensions: defaultAnnotationDimensions(), programId: "prog_strip_variants",
    callModel: emptyModel.callModel, stripGeneratedAnnotationMarkup: true,
  });
  assert.equal(
    result.contents.learning_plan[0].content,
    `<p>A B C outer inner tail <span class="keep">unchanged</span> <strong>bold</strong></p>`,
    "every annotation span unwrapped (all quoting styles, nested included); other markup byte-identical",
  );
  assert.equal(JSON.stringify(result.contents).includes("data-annotation"), false);

  const edge = contents();
  edge.learning_plan[0].content = `<p>plain 1 < 2 and data-annotation=gad is just text</p>`;
  edge.learning_plan[0].outcomes = `<p><span data-annotation="gad">never closed`;
  const edgeResult = await mapDocumentAnnotations(edge, STRUCTURE, {
    dimensions: defaultAnnotationDimensions(), programId: "prog_strip_edge",
    callModel: emptyModel.callModel, stripGeneratedAnnotationMarkup: true,
  });
  assert.equal(edgeResult.contents.learning_plan[0].content, `<p>plain 1 < 2 and data-annotation=gad is just text</p>`,
    "non-HTML input returns unchanged, no throw");
  assert.equal(edgeResult.contents.learning_plan[0].outcomes, `<p><span data-annotation="gad">never closed`,
    "a span with no end tag is skipped, not spliced");
});

test("batch reply unfenced: a plain object reply behaves exactly as before", async () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_outcomes", valueSource: "user",
      semantic: { role: "course_outcomes", confirmed: true },
      fields: [
        { name: "course_outcome", valueSource: "user", semantic: { role: "course_outcome", confirmed: true } },
        { name: "course_indicator", valueSource: "user", semantic: { role: "course_indicator", confirmed: true } },
      ],
    }],
  };
  const docs = () => ({
    course_outcomes: [{
      course_outcome: "<p>Apply gender-responsive practice in group work.</p>",
      course_indicator: "<p>Summaries are presented clearly.</p>",
    }],
  });
  let calls = 0;
  const callModel = async (fields) => {
    calls += 1;
    return {
      fields: fields.map(entry => ({
        id: entry.id,
        annotations: entry.field === "course_outcome" ? [{ key: "gad", quote: "gender-responsive practice" }] : [],
      })),
    };
  };
  const result = await mapDocumentAnnotations(docs(), structure, {
    dimensions: defaultAnnotationDimensions(),
    contentKey: "unfenced-batch-reply",
    callModel,
  });
  assert.equal(calls, 1, "unfenced reply accepted first try");
  assert.match(result.contents.course_outcomes[0].course_outcome, /<span data-annotation="gad">gender-responsive practice<\/span>/);
  assert.deepEqual(result.issues, []);
});
