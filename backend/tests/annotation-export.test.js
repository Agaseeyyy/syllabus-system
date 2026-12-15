const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = path.resolve(__dirname, "../src");
const { annotationsEnabled, buildFillArgument } = require("../src/modules/templates/builder/docbuilder");

const MARKED = '<p>A <span data-annotation="sdg">marked</span> statement</p>';

/** Every run-level annotation key anywhere in the fill plan. */
function collectAnnotationKeys(value, found = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectAnnotationKeys(item, found);
    return found;
  }
  if (value && typeof value === "object") {
    if (typeof value.annotation === "string") found.push(value.annotation);
    for (const item of Object.values(value)) collectAnnotationKeys(item, found);
  }
  return found;
}

function fillPlan(options) {
  return buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots: {
      scalars: [
        { name: "course_description", richText: true },
        { name: "course_title", type: "blockText" },
      ],
      loops: [{ name: "learning_plan", fields: [{ name: "topics", cellIndex: 1 }] }],
    },
    data: {
      course_description: MARKED,
      course_title: MARKED,
      learning_plan: [{ week: 1, topics: MARKED }],
    },
    lockedFields: {},
    defaultFontFamily: "Arial",
    ...options,
  });
}

test("internal export keeps annotations and ships the DOCX highlight map", () => {
  const plan = fillPlan();
  assert.deepEqual([...new Set(collectAnnotationKeys(plan.scalars))], ["sdg"], "inline and block scalars keep their mark");
  assert.deepEqual([...new Set(collectAnnotationKeys(plan.loops))], ["sdg"], "loop cell keeps its mark");
  assert.deepEqual(plan.annotationHighlights, { sdg: "cyan", gad: "yellow", ai: "green" });
  assert.equal(plan.annotationLegend, "Highlights: SDG (cyan), GAD (yellow), AI (green)", "one-line key derived from the same dimension map");
});

test("a configured custom dimension gets its Word highlight and legend entry", () => {
  const marked = '<p>A <span data-annotation="dei">inclusive</span> statement</p>';
  const plan = buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots: {
      scalars: [{ name: "course_description", richText: true }],
      loops: [{ name: "learning_plan", fields: [{ name: "topics", cellIndex: 1 }] }],
    },
    data: {
      course_description: marked,
      learning_plan: [{ week: 1, topics: marked }],
    },
    lockedFields: {},
    defaultFontFamily: "Arial",
    annotationDimensions: [
      { key: "sdg", label: "SDG", color: "cyan" },
      { key: "gad", label: "GAD", color: "yellow" },
      { key: "ai", label: "AI", color: "green" },
      { key: "dei", label: "DEI", color: "magenta" },
    ],
  });
  assert.deepEqual(plan.annotationHighlights, { sdg: "cyan", gad: "yellow", ai: "green", dei: "magenta" });
  assert.equal(plan.annotationLegend, "Highlights: SDG (cyan), GAD (yellow), AI (green), DEI (magenta)");
  assert.deepEqual([...new Set(collectAnnotationKeys(plan.scalars))], ["dei"]);
  assert.deepEqual([...new Set(collectAnnotationKeys(plan.loops))], ["dei"]);
});

test("a custom dimension on lightGray (and legacy grey) ships a valid Word highlight", () => {
  // SetHighlight throws on values outside the highlightColor enum and the
  // fill script swallows that throw, so an invalid name (the retired `grey`)
  // would silently export unhighlighted. The payload must carry `lightGray`.
  const marked = '<p>A <span data-annotation="dei">inclusive</span> statement</p>';
  const slots = {
    scalars: [{ name: "course_description", richText: true }],
    loops: [{ name: "learning_plan", fields: [{ name: "topics", cellIndex: 1 }] }],
  };
  const data = {
    course_description: marked,
    learning_plan: [{ week: 1, topics: marked }],
  };
  for (const color of ["lightGray", "grey"]) {
    const plan = buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
      slots,
      data,
      lockedFields: {},
      defaultFontFamily: "Arial",
      annotationDimensions: [
        { key: "sdg", label: "SDG", color: "cyan" },
        { key: "dei", label: "DEI", color },
      ],
    });
    assert.equal(plan.annotationHighlights.dei, "lightGray", `"${color}" must map to the Word enum value lightGray`);
    assert.match(plan.annotationLegend, /DEI \(lightGray\)/);
    assert.deepEqual([...new Set(collectAnnotationKeys(plan.scalars))], ["dei"]);
  }
});

test("an unmarked plan carries no legend line", () => {
  const plan = buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots: {
      scalars: [{ name: "course_description", richText: true }],
      loops: [{ name: "learning_plan", fields: [{ name: "topics", cellIndex: 1 }] }],
    },
    data: {
      course_description: "<p>Plain statement</p>",
      learning_plan: [{ week: 1, topics: "<p>Plain topic</p>" }],
    },
    lockedFields: {},
    defaultFontFamily: "Arial",
  });
  assert.equal("annotationLegend" in plan, false, "no highlighted run anywhere in the plan = no key line");
});

test("only a real boolean true enables the layer", () => {
  assert.equal(annotationsEnabled(undefined), true, "absent keeps the staff default");
  assert.equal(annotationsEnabled(true), true);
  for (const value of [false, "true", "false", 1, 0, null, {}, []]) {
    assert.equal(annotationsEnabled(value), false, `annotations=${JSON.stringify(value)} must render clean`);
  }
});

test("a truthy non-boolean flag still renders clean in the fill plan", () => {
  for (const value of ["false", "true", 1, 0, null, {}]) {
    const plan = fillPlan({ annotations: value });
    assert.deepEqual(
      collectAnnotationKeys(plan.scalars),
      [],
      `annotations=${JSON.stringify(value)} must not annotate`,
    );
    assert.deepEqual(collectAnnotationKeys(plan.loops), []);
    assert.equal("annotationHighlights" in plan, false);
  }
  // Absent (or an explicit undefined) keeps the staff default.
  for (const value of [undefined, true]) {
    const plan = fillPlan({ annotations: value });
    assert.deepEqual([...new Set(collectAnnotationKeys(plan.scalars))], ["sdg"]);
  }
});

test("annotations:false removes every mark from the fill plan", () => {
  const plan = fillPlan({ annotations: false });
  assert.deepEqual(collectAnnotationKeys(plan.scalars), []);
  assert.deepEqual(collectAnnotationKeys(plan.loops), []);
  assert.equal("annotationHighlights" in plan, false, "a disabled export carries no palette at all");
  assert.equal("annotationLegend" in plan, false, "a disabled export carries no legend either");
  // Text is untouched — only the mark is gone.
  const allText = JSON.stringify(plan);
  assert.match(allText, /marked/);
  assert.doesNotMatch(allText, /data-annotation/);
});

test("the fill script applies the payload highlight and ignores a missing map", () => {
  const script = fs.readFileSync(
    path.join(SRC, "modules/templates/builder/scripts/fill-document.script.js"),
    "utf8",
  );
  const helper = script.slice(
    script.indexOf("function applyAnnotationHighlight("),
    script.indexOf("// Filled fields use the same justified default"),
  );
  assert.ok(helper.length > 0, "applyAnnotationHighlight is present in the fill script");

  const logs = [];
  const context = vm.createContext({
    cfg: { annotationHighlights: { sdg: "cyan", gad: "yellow", ai: "green" } },
    console: { log: (line) => logs.push(String(line)) },
  });
  vm.runInContext(helper, context);

  const apply = (rData) => {
    const seen = [];
    context.applyAnnotationHighlight({ SetHighlight: (value) => seen.push(value) }, rData);
    return seen;
  };

  assert.deepEqual(apply({ annotation: "sdg" }), ["cyan"]);
  assert.deepEqual(apply({ annotation: "gad" }), ["yellow"]);
  assert.deepEqual(apply({ annotation: "ai" }), ["green"]);
  assert.deepEqual(apply({ annotation: "bogus" }), [], "an unknown key highlights nothing");
  assert.deepEqual(apply({ text: "unmarked" }), [], "an unmarked run is untouched");
  // A throwing Office API call must not abort the export.
  assert.doesNotThrow(() =>
    context.applyAnnotationHighlight({ SetHighlight() { throw new Error("no highlight support"); } }, { annotation: "sdg" }),
  );
  // ...and it must not be swallowed silently either: the reason is logged.
  const failureLog = logs.find((line) => line.includes("ANNOTATION_HIGHLIGHT_FAILED:"));
  assert.ok(failureLog, "a refused highlight is logged");
  assert.match(failureLog, /"annotation":"sdg"/);
  assert.match(failureLog, /"highlight":"cyan"/);
  assert.match(failureLog, /no highlight support/);
  // No palette in the payload = no highlight, even if a key survived.
  context.cfg = {};
  assert.deepEqual(apply({ annotation: "sdg" }), []);
});

test("the fill script inserts the legend once, above the first highlighted table", () => {
  const script = fs.readFileSync(
    path.join(SRC, "modules/templates/builder/scripts/fill-document.script.js"),
    "utf8",
  );
  const helpers = script.slice(
    script.indexOf("var annotationLegendInserted = false;"),
    script.indexOf("// Filled fields use the same justified default"),
  );
  assert.ok(helpers.length > 0, "legend helpers are present in the fill script");

  const context = vm.createContext({
    cfg: { annotationLegend: "Highlights: SDG (cyan), GAD (yellow), AI (green)" },
    Api: {
      RGB: (r, g, b) => [r, g, b],
      CreateParagraph: () => ({
        elements: [],
        AddElement(element) { this.elements.push(element); },
        SetJc(value) { this.jc = value; },
      }),
      CreateRun: () => ({
        text: "",
        AddText(value) { this.text = value; },
        SetFontSize(value) { this.fontSize = value; },
        SetColor(value) { this.color = value; },
      }),
    },
    doc: {
      added: [],
      AddElement(pos, element) { this.added.push({ pos, element }); },
    },
  });
  vm.runInContext(helpers, context);

  assert.equal(context.dataHasAnnotation([{ cells: [{ paragraphs: [{ runs: [{ annotation: "gad" }] }] }] }]), true, "nested loop runs are detected");
  assert.equal(context.dataHasAnnotation([{ runs: [{ text: "plain" }] }]), false);

  const table = { GetPosInParent: () => 4 };
  context.insertAnnotationLegendAboveTable(table);
  assert.equal(context.doc.added.length, 1, "legend inserted exactly once");
  assert.equal(context.doc.added[0].pos, 4, "inserted at the table position (directly above it)");
  const legendRun = context.doc.added[0].element.elements[0];
  assert.equal(legendRun.text, "Highlights: SDG (cyan), GAD (yellow), AI (green)");
  assert.equal(legendRun.fontSize, 18, "small print (9pt in half-points)");

  context.insertAnnotationLegendAboveTable(table);
  assert.equal(context.doc.added.length, 1, "a second highlighted table gets no second legend");

  context.annotationLegendInserted = false;
  context.cfg = {};
  context.insertAnnotationLegendAboveTable(table);
  assert.equal(context.doc.added.length, 1, "no legend text in the payload = no insertion");
});

// ── entrypoints ────────────────────────────────────────────────────────────
// Both export entrypoints funnel through generateTemplateDocument(id, data,
// { annotations }). Stub the modules they reach for so the test can read the
// option object each one sends.

function stubModule(relativePath, exports) {
  const resolved = require.resolve(path.join(SRC, relativePath));
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports,
    children: [],
    paths: [],
  };
  return resolved;
}

function requireFresh(relativePath) {
  const resolved = require.resolve(path.join(SRC, relativePath));
  delete require.cache[resolved];
  return require(resolved);
}

const calls = [];
stubModule("modules/templates/index.js", {
  templateService: {
    async generateTemplateDocument(id, data, options) {
      calls.push({ id, options });
      return { buffer: Buffer.from("docx"), template: { name: "tpl" } };
    },
  },
  normalizeProgramPoCoContents: (contents) => contents,
  fillEmptyWithPlaceholders: (contents) => contents,
  stripUnresolvedPlaceholders: (contents) => ({ contents, removed: 0 }),
});
stubModule("shared/lib/document-converter.js", { convertDocxBufferToPdf: async () => Buffer.from("pdf") });
stubModule("modules/syllabus/services/standards.service.js", {
  resolveSyllabusStandards: async () => ({ contents: { topics: "plain" } }),
});
stubModule("modules/syllabus/syllabus.service.js", { assertSyllabusOwner: () => {} });

test("the staff DOCX export keeps annotations by default and honours an explicit false", async () => {
  const controller = requireFresh("modules/templates/template.controller.js");
  const run = (body) =>
    new Promise((resolve, reject) => {
      const res = {
        setHeader() {},
        end() { resolve(); },
        send() { resolve(); },
      };
      controller.exportSyllabus({ params: { id: "tpl-1" }, body }, res, reject);
    });

  // The controller forwards the caller's value untouched; the export funnel
  // applies the single coercion rule (proven in annotation-staff-export.test.js).
  calls.length = 0;
  await run({ syllabus: { topics: "x" } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.annotations, undefined, "absent stays absent, so the funnel keeps the default");

  calls.length = 0;
  await run({ syllabus: { topics: "x" }, annotations: false });
  assert.equal(calls[0].options.annotations, false, "explicit false is honoured");

  calls.length = 0;
  await run({ syllabus: { topics: "x" }, annotations: "false" });
  assert.equal(calls[0].options.annotations, "false", "a non-boolean is forwarded for the funnel to reject");

  // programId is how the export resolves the program's configured dimensions:
  // a string travels untouched, anything else becomes undefined (built-ins).
  calls.length = 0;
  await run({ syllabus: { topics: "x" }, programId: "prog-1" });
  assert.equal(calls[0].options.programId, "prog-1", "a string programId is forwarded so custom dimensions resolve");
  calls.length = 0;
  await run({ syllabus: { topics: "x" }, programId: 42 });
  assert.equal(calls[0].options.programId, undefined, "a non-string programId is dropped, never coerced");
});

test("public share always forces annotations off", async () => {
  const db = require(path.join(SRC, "shared/lib/db"));
  const original = db.prisma;
  db.prisma = {
    syllabus: {
      findFirst: async () => ({
        id: `public-${Date.now()}-${Math.random()}`,
        status: "APPROVED",
        archived: false,
        courseId: "course-1",
        programId: "program-1",
        academicYear: "2025-2026",
        semester: "1",
        yearLevel: "1",
        standardsSnapshot: null,
        choiceSelections: null,
        selectedProgramOutcomes: null,
        templateId: "tpl-1",
        contents: { topics: '<p>a <span data-annotation="sdg">b</span></p>' },
        updatedAt: new Date(),
        template: { structure: {} },
        courses: { courseCode: "CS101" },
      }),
    },
  };
  try {
    const service = requireFresh("modules/syllabus/services/public-syllabus.service.js");
    calls.length = 0;
    const { buffer } = await service.getPublicSyllabusPdfBuffer("share-token");
    assert.equal(buffer.toString(), "pdf");
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].options, { annotations: false });
  } finally {
    db.prisma = original;
  }
});

test("a refused highlight reaches the backend log on stderr, not the data channel", () => {
  // The fill script has one channel (stdout), so it writes the marker there.
  const script = fs.readFileSync(
    path.join(SRC, "modules/templates/builder/scripts/fill-document.script.js"),
    "utf8",
  );
  const scriptLog = script.split(/\r?\n/).find((line) => line.includes("ANNOTATION_HIGHLIGHT_FAILED:"));
  assert.ok(scriptLog, "the fill script emits the marker");
  assert.match(scriptLog, /console\.log\(/, "a builder script reports on its stdout channel");

  // The backend relay is a diagnostic: stderr, like every other template warning.
  const docbuilder = fs.readFileSync(path.join(SRC, "modules/templates/builder/docbuilder.js"), "utf8");
  const relayLine = docbuilder.split(/\r?\n/).find((line) => line.includes("ANNOTATION_HIGHLIGHT_FAILED:"));
  assert.ok(relayLine, "the backend relays the marker");
  assert.match(relayLine, /console\.warn\(/);
  assert.doesNotMatch(relayLine, /console\.log\(/);
});
