const test = require("node:test");
const assert = require("node:assert/strict");
const {
  formatGradingCriteria,
  normalizeGradingCriteriaParentheses,
  withGradingCriteriaParenthesisCount,
} = require("@syllabus-system/shared");

test("grading criteria formatting uses the saved category label and omits empty parentheses", () => {
  assert.equal(formatGradingCriteria("", "classStanding"), "<strong>Class Standing</strong>");
  assert.equal(formatGradingCriteria("<p></p>", "classStanding"), "<p><strong>Class Standing</strong></p>");
  assert.equal(formatGradingCriteria("Attendance and participation", "classStanding"),
    "<strong>Class Standing</strong> (Attendance and participation)");
  assert.equal(formatGradingCriteria("Project (Research journal)", "classStanding"),
    "<strong>Class Standing</strong> (Research journal)");
});

test("rich grading criteria bolds the category and preserves inline descriptions and nested parentheses", () => {
  assert.equal(formatGradingCriteria("<p><em>Attendance (weekly)</em></p>", "classStanding"),
    "<p><strong>Class Standing</strong> (<em>Attendance (weekly)</em>)</p>");
});

test("existing bold labels and parenthesized descriptions remain idempotent", () => {
  const formatted = "<p><strong>Class Standing</strong> (<em>Attendance (weekly)</em>)</p>";
  assert.equal(formatGradingCriteria(formatted, "classStanding"), formatted);
  const generated = "<strong>Class Standing</strong> (Attendance (weekly))";
  assert.equal(formatGradingCriteria(formatGradingCriteria("(Attendance (weekly))", "classStanding"), "classStanding"), generated);
});

test("bold wrappers around a category and description do not bold the whole description", () => {
  assert.equal(formatGradingCriteria("<strong>Class Standing (Attendance)</strong>", "classStanding"),
    "<strong>Class Standing</strong> (Attendance)");
  assert.equal(formatGradingCriteria("Class Standing (<strong>Quizzes</strong>)", "classStanding"),
    "<strong>Class Standing</strong> (<strong>Quizzes</strong>)");
});

test("HTML entities and parenthetical placeholders survive formatting", () => {
  const formatted = "<strong>Examination</strong> (Student's work &amp; samples)";
  assert.equal(formatGradingCriteria("Student&#39;s work &amp; samples", "examination"), formatted);
  assert.equal(formatGradingCriteria(formatted, "examination"), formatted);
  assert.equal(formatGradingCriteria("Describe the work ([DESCRIPTION])", "classStanding"),
    "<strong>Class Standing</strong> (Describe the work ([DESCRIPTION]))");
});

test("TOTAL is bold without retaining a description", () => {
  assert.equal(formatGradingCriteria("<p><em>Extra notes</em></p>", "total"),
    "<p><strong>TOTAL</strong></p>");
  assert.equal(formatGradingCriteria("TOTAL (100%)", "total"), "<strong>TOTAL</strong>");
});

test("template and custom bindings preserve imported content verbatim", () => {
  const placeholder = "[Describe criteria (including examples)]";
  assert.equal(formatGradingCriteria(placeholder, "template"), placeholder);
  assert.equal(formatGradingCriteria("<p>Custom category (local policy)</p>", "customCategory"),
    "<p>Custom category (local policy)</p>");
});

test("a description insertion keeps only the category bold and preserves other managed cells", () => {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const loop = { name: "renamed_policy", binding: "grading_system", valueSource: "grading",
    gradingRowBindings: ["classStanding", "examination"], fields: [
      { name: "detail", binding: "grading_criteria", valueSource: "user" },
      { name: "weight", binding: "grading_percentage", valueSource: "grading" },
    ] };
  const structure = { variables: [], loops: [loop] };
  const rows = [{ detail: "<strong>Class Standing</strong>", weight: "40%" },
    { detail: "<strong>Examination</strong>", weight: "30%" }];
  const document = buildOperationDocument({ contents: { renamed_policy: rows }, structure });
  const target = [...document.targets.values()].find(target => target.kind === "cell" && target.rowIndex === 0);
  const operation = { id: "add-description", kind: "insert_text", targetId: target.id, selectionIds: [],
    anchorId: null, position: "after", findText: "Class Standing", mark: null, listType: null,
    count: 1, instruction: "Add a description", dependsOn: [] };
  const result = applyOperationGroup(rows, { targetSection: loop.name, definition: loop, operations: [operation] },
    { values: [{ operationId: operation.id, value: " (Attendance (weekly))" }] }, structure);
  assert.equal(result[0].detail, "<strong>Class Standing</strong> (Attendance (weekly))");
  assert.equal(result[0].weight, rows[0].weight);
  assert.deepEqual(result[1], rows[1]);
  assert.equal(rows[0].detail, "<strong>Class Standing</strong>");
});

// §95 — the formatter must recognize an already-wrapped description (including
// markup-split, unbalanced cosmetic runs) so repeated resolver passes do not
// keep appending outer parenthesis pairs and changing the stored bytes.
const TRIPLE_RUN = "<strong>Project</strong> (((<span></span><span>(</span><span>Project Rubric Rating (</span><span>Output for Midterm and Finals)</span>)))";
const QUADRUPLE_RUN = "<strong>Project</strong> ((((<span></span><span>(</span><span>Project Rubric Rating (</span><span>Output for Midterm and Finals)</span>))))";

test("formatGradingCriteria is idempotent on plain and marked-up values", () => {
  for (const value of [
    "Attendance and participation",
    "<p><em>Attendance (weekly)</em></p>",
    TRIPLE_RUN,
    QUADRUPLE_RUN,
    "<p><strong>Project</strong> <span>(</span>Inner description<span>)</span></p>",
  ]) {
    const once = formatGradingCriteria(value, "project");
    assert.equal(formatGradingCriteria(once, "project"), once, value);
  }
});

test("formatGradingCriteria leaves existing redundant outer parenthesis runs unchanged", () => {
  assert.equal(formatGradingCriteria(TRIPLE_RUN, "project"), TRIPLE_RUN);
  assert.equal(formatGradingCriteria(QUADRUPLE_RUN, "project"), QUADRUPLE_RUN);
});

test("formatGradingCriteria recognizes inline span/strong around the inner opening parenthesis", () => {
  const span = "<p><strong>Project</strong> ((<span>(</span>Continuous (40%) and exams (60%)))</p>";
  assert.equal(formatGradingCriteria(span, "project"), span);
  const strong = "<strong>Project</strong> ((<strong>(</strong>Project Rubric Rating (<strong>Output)</strong>))";
  assert.equal(formatGradingCriteria(strong, "project"), strong);
});

test("formatGradingCriteria adds exactly one pair to an unwrapped value and preserves internal parentheses", () => {
  assert.equal(formatGradingCriteria("Attendance and participation", "classStanding"),
    "<strong>Class Standing</strong> (Attendance and participation)");
  assert.equal(formatGradingCriteria("Continuous (40%) and exams (60%)", "project"),
    "<strong>Project</strong> (Continuous (40%) and exams (60%))");
});

test("formatGradingCriteria keeps empty and whitespace-only behavior", () => {
  assert.equal(formatGradingCriteria("", "project"), "<strong>Project</strong>");
  assert.equal(formatGradingCriteria("   ", "project"), "<strong>Project</strong>");
});

test("normalizeGradingCriteriaParentheses collapses only redundant outer pairs", () => {
  const collapsed = "<strong>Project</strong> (<span></span><span>(</span><span>Project Rubric Rating (</span><span>Output for Midterm and Finals)</span>)";
  assert.equal(normalizeGradingCriteriaParentheses(TRIPLE_RUN), collapsed);
  assert.equal(normalizeGradingCriteriaParentheses(QUADRUPLE_RUN), collapsed);
  assert.equal(normalizeGradingCriteriaParentheses(collapsed), collapsed, "collapsed form is stable");
  assert.equal(normalizeGradingCriteriaParentheses("<strong>Project</strong> (Deliverables)"),
    "<strong>Project</strong> (Deliverables)", "a single legitimate pair is untouched");
  assert.equal(normalizeGradingCriteriaParentheses("Continuous (40%) and exams (60%)"),
    "Continuous (40%) and exams (60%)", "internal parentheses are not touched");
});

test("withGradingCriteriaParenthesisCount reconstructs exact historical pass counts", () => {
  const cell = "<p><strong>Project</strong> (((<span>(</span><span>x)</span>)))</p>";
  assert.equal(withGradingCriteriaParenthesisCount(cell, 1),
    "<p><strong>Project</strong> (<span>(</span><span>x)</span>)</p>");
  assert.equal(withGradingCriteriaParenthesisCount(cell, 3), cell);
  assert.equal(withGradingCriteriaParenthesisCount(cell, 4),
    "<p><strong>Project</strong> ((((<span>(</span><span>x)</span>))))</p>");
});
