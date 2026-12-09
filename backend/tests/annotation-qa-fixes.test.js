const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");
const {
  buildAnnotationPrompt,
  mapDocumentAnnotations,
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
      fields: [{
        name: "content",
        valueSource: "user",
        semantic: { confirmed: true, role: "learning_content", id: "f_content" },
      }],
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
    learning_plan: [{ content: "<p>Week 1: inclusive design workshop.</p>" }],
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
  assert.ok(sentNames.includes("course_title"), "course-filled prose is sent even when generation is disabled");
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
  assert.equal(first.calls.length, 1);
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
  assert.equal(third.calls.length, 1, "edited content is re-sent");
});

test("the prompt carries the reference-document marking rules", () => {
  const prompt = buildAnnotationPrompt(defaultAnnotationModules());
  assert.match(prompt, /precedence GAD > AI > SDG/);
  assert.match(prompt, /GAD\/GEDI, gender-responsive, gender-fair, gender equity, inclusivity/);
  assert.match(prompt, /accept a goal ID/);
  assert.match(prompt, /not a bare concept label/);
  // Precision: an environmental/sustainability consequence is SDG, never GAD.
  assert.match(prompt, /e-waste from campus computing\), SDG wins over GAD\./);
  // Positive: tool use in an assessment or resource cell is AI content.
  assert.match(prompt, /Similarity reports from Turnitin and Grammarly are/);
  assert.match(prompt, /in an assessment or resource cell must be marked AI/);
  // Negative: a bare usage/tracking sentence in prose is never AI content.
  assert.match(prompt, /'Track Turnitin usage each term and review the/);
  assert.match(prompt, /states no purpose and gets no mark/);
  assert.match(prompt, /must state what the tool is used for/);
  assert.match(prompt, /AI-tool use in an assessment or resource cell is AI content/);
});

function defaultAnnotationModules() {
  return defaultAnnotationDimensions();
}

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
