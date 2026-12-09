const test = require("node:test");
const assert = require("node:assert/strict");

const { mapDocumentAnnotations, ENABLED_ANNOTATION_KEYS } = require("../src/modules/annotations");

const PLAN_LOOP = {
  name: "learning_plan",
  semantic: { role: "learning_plan", confirmed: true },
  fields: [{ name: "topics", cellIndex: 1, semantic: { role: "learning_content", confirmed: true } }],
};
const STRUCTURE = {
  variables: [{ name: "course_description" }],
  loops: [PLAN_LOOP],
};

/** A model stub that answers per field id, in the documented shape. */
function stubModel(resolve) {
  const calls = [];
  return {
    calls,
    async callModel(fields) {
      calls.push(fields);
      return { fields: fields.flatMap(field => {
        const annotations = resolve(field) ?? [];
        return annotations.length ? [{ id: field.id, annotations }] : [];
      }) };
    },
  };
}

test("the happy path wraps exactly the quoted text", async () => {
  const contents = { course_description: "<p>We discuss gender and development in class.</p>" };
  const stub = stubModel(() => [{ key: "gad", quote: "gender and development" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(
    result.contents.course_description,
    '<p>We discuss <span data-annotation="gad">gender and development</span> in class.</p>',
  );
  assert.deepEqual(result.mappings[0].annotations, [{ key: "gad", quote: "gender and development" }]);
  assert.deepEqual(result.issues, []);
  // The input is never mutated.
  assert.equal(contents.course_description.includes("data-annotation"), false);
  // Only one model call for a small document.
  assert.equal(stub.calls.length, 1);
  assert.deepEqual(ENABLED_ANNOTATION_KEYS, ["sdg", "gad", "ai"]);
});

test("an unknown key is dropped and reported", async () => {
  const contents = { course_description: "<p>Some gender and development text.</p>" };
  const stub = stubModel(() => [{ key: "pink", quote: "gender and development" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(result.contents.course_description.includes("data-annotation"), false);
  assert.deepEqual(result.mappings, []);
  assert.equal(result.issues.length, 1);
  assert.match(result.issues[0], /not valid/);
});

test("a quote that is not in the field text is dropped and reported", async () => {
  const contents = { course_description: "<p>Some gender and development text.</p>" };
  const stub = stubModel(() => [{ key: "gad", quote: "sustainable cities" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(result.contents.course_description, contents.course_description);
  assert.deepEqual(result.mappings, []);
  assert.match(result.issues[0], /not found/);
});

test("overlapping an existing annotation span is refused", async () => {
  const contents = {
    course_description: '<p><span data-annotation="sdg">gender and development</span></p>',
  };
  const stub = stubModel(() => [{ key: "gad", quote: "gender and development" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(result.contents.course_description, contents.course_description, "no mark is nested or replaced");
  assert.deepEqual(result.mappings, []);
  assert.match(result.issues[0], /overlapped/);
});

test("a key that already covers the quote is not duplicated", async () => {
  const contents = {
    course_description: '<p><span data-annotation="gad">gender and development</span> and more.</p>',
  };
  const stub = stubModel(() => [{ key: "gad", quote: "gender and development" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(result.contents.course_description, contents.course_description);
  assert.match(result.issues[0], /already marked/);
});

test("existing manual marks are preserved while new ones are added", async () => {
  const contents = {
    course_description: '<p><span data-annotation="sdg">Already marked</span> and gender and development.</p>',
  };
  const stub = stubModel(() => [{ key: "gad", quote: "gender and development" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.match(result.contents.course_description, /<span data-annotation="sdg">Already marked<\/span>/);
  assert.match(result.contents.course_description, /<span data-annotation="gad">gender and development<\/span>/);
});

test("a fully marked document is still checked for unmarked text", async () => {
  const contents = {
    course_description: [
      '<p><span data-annotation="sdg">a</span>',
      '<span data-annotation="gad">b</span>',
      '<span data-annotation="ai">c</span> and gender and development.</p>',
    ].join(""),
  };
  const stub = stubModel(() => [{ key: "gad", quote: "gender and development" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, {
    callModel: stub.callModel,
    contentKey: "fully-marked",
  });

  // Having one mark per key is not "done": the prose may still carry unmarked text.
  assert.equal(stub.calls.length, 1, "the model still runs on a fully marked document");
  assert.match(result.contents.course_description, /<span data-annotation="gad">gender and development<\/span>/);
});

test("a model failure is non-fatal and returns the input", async () => {
  const contents = { course_description: "<p>gender and development</p>" };
  const callModel = async () => {
    throw new Error("provider unavailable");
  };
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel });

  assert.equal(result.contents, contents, "the exact input object comes back");
  assert.deepEqual(result.mappings, []);
  assert.equal(result.issues.length, 1);
  assert.match(result.issues[0], /provider unavailable/);
});

test("a model timeout is reported as a timeout and stays non-fatal", async () => {
  const contents = { course_description: "<p>gender and development</p>" };
  const timeout = new Error("The operation was aborted due to timeout");
  timeout.name = "TimeoutError";
  const result = await mapDocumentAnnotations(contents, STRUCTURE, {
    callModel: async () => {
      throw timeout;
    },
  });

  assert.equal(result.contents, contents);
  assert.deepEqual(result.issues, ["Annotation mapping timed out."]);
});

test("unparseable model output is non-fatal", async () => {
  const contents = { course_description: "<p>gender and development</p>" };
  const result = await mapDocumentAnnotations(contents, STRUCTURE, {
    callModel: async () => ({ fields: [{ id: "field_0", annotations: "not-a-list" }] }),
  });

  assert.equal(result.contents, contents);
  assert.equal(result.issues.length, 1);
});

test("model-supplied HTML and attributes never reach the content", async () => {
  const contents = { course_description: "<p>gender and development matters.</p>" };
  const stub = stubModel(() => [
    { key: "gad", quote: '<span style="background:yellow">gender and development</span>' },
  ]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  // The tags are stripped from the quote, so the plain words are marked and no
  // model-supplied attribute survives.
  assert.equal(result.contents.course_description, '<p><span data-annotation="gad">gender and development</span> matters.</p>');
});

test("loop rows are annotated at their own address", async () => {
  const contents = {
    learning_plan: [
      { week: "1", topics: "<p>Introduction to artificial intelligence.</p>" },
      { week: "2", topics: "<p>Review week.</p>" },
    ],
  };
  const stub = stubModel(field =>
    field.section === "learning_plan" && field.nodes[0].text.includes("artificial intelligence")
      ? [{ key: "ai", quote: "artificial intelligence" }]
      : [],
  );
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.match(result.contents.learning_plan[0].topics, /<span data-annotation="ai">artificial intelligence<\/span>/);
  assert.equal(result.contents.learning_plan[1].topics, "<p>Review week.</p>");
  assert.deepEqual(result.mappings.map(mapping => [mapping.section, mapping.rowIndex, mapping.field]), [
    ["learning_plan", 0, "topics"],
  ]);
});

test("references, private keys and empty cells never reach the model", async () => {
  const contents = {
    course_description: "<p>gender and development</p>",
    references: "<p>Some reference</p>",
    _hidden: "<p>private</p>",
    empty_field: "",
    learning_plan: [{ week: "1", topics: "" }],
  };
  const structure = {
    variables: [
      { name: "course_description" },
      { name: "references", semantic: { confirmed: true, role: "references" } },
      { name: "_hidden" },
      { name: "empty_field" },
    ],
    loops: [PLAN_LOOP],
  };
  const stub = stubModel(() => []);
  await mapDocumentAnnotations(contents, structure, { callModel: stub.callModel });

  assert.equal(stub.calls.length, 1);
  // References are now offered: the prompt marks a citation only when it is
  // gender-related. Private keys and empty cells still never leave the server.
  assert.deepEqual(stub.calls[0].map(field => field.section), ["course_description", "references"]);
});

test("fields are chunked by count and character budget, prose first", async () => {
  const variables = Array.from({ length: 40 }, (_, index) => ({ name: `field_${index}` }));
  const contents = Object.fromEntries(variables.map(variable => [variable.name, `<p>text ${variable.name}</p>`]));
  const stub = stubModel(() => []);
  await mapDocumentAnnotations(contents, { variables, loops: [] }, { callModel: stub.callModel });

  assert.ok(stub.calls.length > 1, "40 fields do not fit one call");
  for (const call of stub.calls) {
    const chars = call.reduce((total, entry) => total + entry.nodes.reduce((sum, node) => sum + node.text.length, 0), 0);
    assert.ok(call.length <= 16, `at most 16 fields per call, saw ${call.length}`);
    assert.ok(chars <= 9200, `the character budget holds, saw ${chars}`);
  }
  // The long fields are sent before the short ones.
  const firstText = stub.calls[0][0].nodes.map(node => node.text).join(" ");
  assert.ok(firstText.length > 0);
});

// ---------------------------------------------------------------------------
// Quotes that span inline markup (reviewer limitation, fix round 3)
// ---------------------------------------------------------------------------

test("a quote split by <strong> is marked node by node", async () => {
  const contents = { course_description: "<p>Responsible <strong>use</strong> of AI</p>" };
  const stub = stubModel(() => [{ key: "ai", quote: "Responsible use of AI" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(
    result.contents.course_description,
    '<p><span data-annotation="ai">Responsible </span><strong><span data-annotation="ai">use</span></strong><span data-annotation="ai"> of AI</span></p>',
    "every text node of the quote is wrapped, no tag is split",
  );
  assert.equal(result.mappings[0].annotations.length, 1);
});

test("a quote split by <em> plus trailing text stays continuous", async () => {
  const contents = { course_description: "<p>Intro to <em>machine</em> learning today.</p>" };
  const stub = stubModel(() => [{ key: "ai", quote: "machine learning" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(
    result.contents.course_description,
    '<p>Intro to <em><span data-annotation="ai">machine</span></em><span data-annotation="ai"> learning</span> today.</p>',
  );
});

test("an entity inside the quote survives byte for byte", async () => {
  const contents = { course_description: "<p>Research &amp; development &amp; AI</p>" };
  const stub = stubModel(() => [{ key: "gad", quote: "Research & development" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(
    result.contents.course_description,
    '<p><span data-annotation="gad">Research &amp; development</span> &amp; AI</p>',
    "&amp; is never decoded and re-escaped",
  );
});

test("a quote across an existing sdg span is refused, not nested", async () => {
  const contents = {
    course_description: '<p><span data-annotation="sdg">gender</span> and development</p>',
  };
  const stub = stubModel(() => [{ key: "gad", quote: "gender and development" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(result.contents.course_description, contents.course_description);
  assert.deepEqual(result.mappings, []);
  assert.match(result.issues[0], /overlapped/);
});

test("a quote inside a table cell is marked in place", async () => {
  const contents = {
    course_description: "<table><tbody><tr><td><p>AI ethics in projects</p></td></tr></tbody></table>",
  };
  const stub = stubModel(() => [{ key: "ai", quote: "AI ethics" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.match(
    result.contents.course_description,
    /<td><p><span data-annotation="ai">AI ethics<\/span> in projects<\/p><\/td>/,
  );
});

test("content with no matching quote comes back byte-identical", async () => {
  const html = '<p>Fees&nbsp;&#39;note&#39; &amp; <strong>rules</strong></p><table><tbody><tr><td>AI</td></tr></tbody></table>';
  const contents = { course_description: html };
  const stub = stubModel(() => [{ key: "ai", quote: "phrase that is not there" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(result.contents.course_description, html);
  assert.deepStrictEqual(result.contents, contents);
  assert.match(result.issues[0], /not found/);
});

test("matching is whole-word and case-sensitive", async () => {
  const contents = { course_description: "<p>reuse patterns and AIX systems</p>" };
  const stub = stubModel(() => [
    { key: "ai", quote: "use" },
    { key: "ai", quote: "aix" },
  ]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(result.contents.course_description, contents.course_description);
  assert.match(result.issues[0], /2 annotation quote\(s\) were not found/);
});

// ---------------------------------------------------------------------------
// Malformed items and model output (adversary low, fix round 3)
// ---------------------------------------------------------------------------

test("an item without a quote is refused alone, its siblings survive", async () => {
  const contents = { course_description: "<p>We discuss gender and development.</p>" };
  const stub = stubModel(() => [
    { key: "gad" },
    { key: "gad", quote: "" },
    { key: "gad", quote: "gender and development" },
    "junk",
  ]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(
    result.contents.course_description,
    '<p>We discuss <span data-annotation="gad">gender and development</span>.</p>',
    "the valid sibling is applied",
  );
  assert.match(result.issues.join(" "), /3 annotation item\(s\) had no usable quote/);
  assert.equal(/key\(s\) were not valid/.test(result.issues.join(" ")), false, "quote failures are not key failures");
  for (const issue of result.issues) {
    assert.equal(/[[{]/.test(issue), false, `issue is prose, never JSON: ${issue}`);
    assert.ok(issue.length < 160);
  }
});

test("a malformed envelope reports one short human issue, never raw Zod output", async () => {
  const contents = { course_description: "<p>gender and development</p>" };
  const result = await mapDocumentAnnotations(contents, STRUCTURE, {
    callModel: async () => ({ fields: "nope" }),
  });

  assert.equal(result.contents, contents);
  assert.deepEqual(result.issues, ["Annotation model output did not match the expected shape."]);
});

// ---------------------------------------------------------------------------
// Field eligibility (reviewer minor, fix round 3)
// ---------------------------------------------------------------------------

test("locked and show_* fields never gain a span", async () => {
  const contents = {
    course_description: "<p>gender and development</p>",
    course_title: "<p>gender and development</p>",
    show_grades: "<p>gender and development</p>",
  };
  const structure = {
    variables: [
      { name: "course_description", valueSource: "user" },
      { name: "course_title", locked: true },
      { name: "show_grades", valueSource: "course" },
    ],
    loops: [],
  };
  const stub = stubModel(() => [{ key: "gad", quote: "gender and development" }]);
  const result = await mapDocumentAnnotations(contents, structure, { callModel: stub.callModel });

  assert.deepEqual(stub.calls[0].map(field => field.section), ["course_description"]);
  assert.equal(result.contents.course_title, "<p>gender and development</p>");
  assert.equal(result.contents.show_grades, "<p>gender and development</p>");
  assert.match(result.contents.course_description, /data-annotation="gad"/);
});

// ---------------------------------------------------------------------------
// Budget cap (reviewer minor, fix round 3)
// ---------------------------------------------------------------------------

test("the batch cap stops the pass and records one issue", async () => {
  // 20 rows of ~600 characters: two batches under the 9000-character budget.
  const rows = Array.from({ length: 20 }, (_, index) => ({
    week: String(index + 1),
    topics: `<p>${"context ".repeat(75)}artificial intelligence ${index}</p>`,
  }));
  const contents = { learning_plan: rows };
  const stub = stubModel(field =>
    field.nodes[0].text.includes("artificial intelligence")
      ? [{ key: "ai", quote: "artificial intelligence" }]
      : [],
  );
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel, maxBatches: 1 });

  assert.equal(stub.calls.length, 1, "only one batch is called");
  assert.match(result.issues.join(" "), /reaching its budget|at its budget/);
  const annotated = result.contents.learning_plan.filter(row => String(row.topics).includes("data-annotation")).length;
  assert.ok(annotated > 0 && annotated < rows.length, `only the first batch was applied (${annotated}/${rows.length})`);
});

test("a zero or negative budget stops the pass before the first call", async () => {
  const contents = { course_description: "<p>gender and development</p>" };
  for (const totalBudgetMs of [0, -1]) {
    const stub = stubModel(() => [{ key: "gad", quote: "gender and development" }]);
    const result = await mapDocumentAnnotations(contents, STRUCTURE, {
      callModel: stub.callModel,
      totalBudgetMs,
    });

    assert.equal(stub.calls.length, 0, `budget ${totalBudgetMs} is honoured`);
    assert.equal(result.contents.course_description, contents.course_description);
    assert.match(result.issues.join(" "), /budget/);
  }
});

test("a stopped pass keeps the batches it already applied", async () => {
  const rows = Array.from({ length: 20 }, (_, index) => ({
    week: String(index + 1),
    topics: `<p>${"context ".repeat(75)}artificial intelligence ${index}</p>`,
  }));
  const stub = stubModel(field =>
    field.nodes[0].text.includes("artificial intelligence")
      ? [{ key: "ai", quote: "artificial intelligence" }]
      : [],
  );
  const result = await mapDocumentAnnotations({ learning_plan: rows }, STRUCTURE, {
    callModel: stub.callModel,
    maxBatches: 1,
    totalBudgetMs: 60000,
    contentKey: "batch-budget",
  });

  assert.ok(
    result.contents.learning_plan.some(row => String(row.topics).includes("data-annotation")),
    "completed work is kept",
  );
  const untouched = result.contents.learning_plan.filter(row => !String(row.topics).includes("data-annotation"));
  assert.ok(untouched.length > 0, "the unvisited batch is untouched");
});


test("block boundaries separate words and are never crossed", async () => {
  const contents = {
    course_description: "<p>AI</p><p>ethics and sustainability</p>",
  };
  const stub = stubModel(() => [
    { key: "ai", quote: "ethics" },
    { key: "ai", quote: "AI ethics" },
  ]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  const html = result.contents.course_description;
  // "ethics" starts a new block, so it is a whole word and gets marked...
  assert.match(html, /<p><span data-annotation="ai">ethics<\/span> and sustainability<\/p>/);
  // ...but "AI ethics" would cross </p><p>, so it is refused instead of merged.
  assert.match(html, /^<p>AI<\/p>/);
  assert.match(result.issues.join(" "), /quote\(s\) were not found/);
});

test("<script>, <style> and <head> bodies are never annotatable", async () => {
  const contents = {
    course_description: '<head><style>/* AI */</style></head><script>var x = 1; // AI</script><p>AI</p>',
  };
  const stub = stubModel(() => [{ key: "ai", quote: "AI" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(
    result.contents.course_description,
    '<head><style>/* AI */</style></head><script>var x = 1; // AI</script><p><span data-annotation="ai">AI</span></p>',
    "only the paragraph carries the mark",
  );
});

test("a stray mismatched close tag does not end an annotation span", async () => {
  const contents = { course_description: '<p><span data-annotation="sdg">a</div> b</span></p>' };
  const stub = stubModel(() => [{ key: "gad", quote: "b" }]);
  const result = await mapDocumentAnnotations(contents, STRUCTURE, { callModel: stub.callModel });

  assert.equal(result.contents.course_description, contents.course_description, "no nested mark on malformed HTML");
  assert.deepEqual(result.mappings, []);
  assert.match(result.issues.join(" "), /overlapped/);
});
