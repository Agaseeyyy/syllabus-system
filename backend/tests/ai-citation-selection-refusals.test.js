"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { selectCitationSources } = require("../src/modules/ai/references/citation-selection");
const { catalogCitationId, canonicalCitation } = require("../src/modules/ai/references/citation-registry");

const base = { publisher: "Campus Press", publishYear: 2025, authors: [{ name: "Smith, Alice" }], sourceTags: ["CSPC_LIBRARY"] };
const catalogBook = (id, biblionumber, overrides = {}) => ({ ...base, id, title: `Topology ${biblionumber}`,
  sourceUrls: [`https://library.example.org/?biblionumber=${biblionumber}`], ...overrides });

test("a supported candidate sharing an alias with an already selected book is refused as alias_conflict", () => {
  const first = catalogBook("first", 10, { isbn13: "9781682859452" });
  const second = catalogBook("second", 11, { isbn13: "9781682859452" });
  const result = selectCitationSources([
    { book: first, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: second, edges: [{ rowIndex: 3, componentId: "board" }] },
  ], { bibliographyLines: [], bibliographyBooks: [] });
  assert.deepEqual([...result.selected.keys()], [first.id], "second must stay unselected exactly as before");
  assert.deepEqual(result.additions, [canonicalCitation(first)]);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "second", title: second.title, reason: "alias_conflict", edges: ["3:board"], conflictWith: "first" },
  ]);
});

test("a supported book at a full protected bibliography is refused as at_limit_no_exchange", () => {
  const anchor = catalogBook("anchor", 20);
  const line = canonicalCitation(anchor);
  const result = selectCitationSources([{ book: catalogBook("newcomer", 21),
    edges: [{ rowIndex: 1, componentId: "cpu" }, { rowIndex: 5, componentId: "memory" }] }],
  { bibliographyLines: [line], bibliographyBooks: [anchor], referenceLimit: 1, protectedCitationIds: [catalogCitationId(anchor)] });
  assert.deepEqual([...result.selected.keys()], []);
  assert.deepEqual(result.additions, []);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "newcomer", title: "Topology 21", reason: "at_limit_no_exchange", edges: ["1:cpu", "5:memory"] },
  ]);
});

test("a supplementary book blocked by the supplementary cap with no removable book is refused as supplementary_cap", () => {
  const supplements = [1, 2, 3, 4, 5].map(n => catalogBook(`supp${n}`, 30 + n, { sourceTags: ["OAPEN"] }));
  const lines = supplements.map(canonicalCitation);
  const result = selectCitationSources([{ book: catalogBook("webby", 40, { sourceTags: ["OAPEN"] }),
    edges: [{ rowIndex: 2, componentId: "stats" }] }],
  { bibliographyLines: lines, bibliographyBooks: supplements, protectedCitationIds: supplements.map(catalogCitationId) });
  assert.deepEqual([...result.selected.keys()], []);
  assert.deepEqual(result.additions, []);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "webby", title: "Topology 40", reason: "supplementary_cap", edges: ["2:stats"] },
  ]);
});

test("a supported book after the addition quota is spent is refused as additions_disallowed", () => {
  const first = catalogBook("first", 50);
  const second = catalogBook("second", 51);
  const result = selectCitationSources([
    { book: first, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: second, edges: [{ rowIndex: 1, componentId: "board" }] },
  ], { bibliographyLines: [], bibliographyBooks: [], maxAdditions: 1 });
  assert.deepEqual([...result.selected.keys()], [first.id]);
  assert.deepEqual(result.additions, [canonicalCitation(first)]);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "second", title: "Topology 51", reason: "additions_disallowed", edges: ["1:board"] },
  ]);
});

test("refusal capture leaves mixed-scenario selection outcomes identical to the frozen algorithm expectation", () => {
  const anchor = catalogBook("anchor", 60, { isbn13: "9781682859452" });
  const alpha = catalogBook("alpha", 61);
  const beta = catalogBook("beta", 62);
  const gamma = catalogBook("gamma", 63, { isbn13: "9781682859452" });
  const delta = catalogBook("delta", 64);
  const anchorLine = canonicalCitation(anchor);
  const result = selectCitationSources([
    { book: alpha, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: beta, edges: [{ rowIndex: 1, componentId: "board" }] },
    { book: gamma, edges: [{ rowIndex: 2, componentId: "stats" }] },
    { book: delta, edges: [{ rowIndex: 0, componentId: "cpu" }] },
  ], { bibliographyLines: [anchorLine], bibliographyBooks: [anchor], referenceLimit: 2, protectedCitationIds: [catalogCitationId(anchor)] });
  assert.deepEqual([...result.selected.keys()], [alpha.id]);
  assert.deepEqual(result.additions, [canonicalCitation(alpha)]);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.refusals, [
    { bookId: "beta", title: beta.title, reason: "at_limit_no_exchange", edges: ["1:board"] },
    { bookId: "gamma", title: gamma.title, reason: "alias_conflict", edges: ["2:stats"], conflictWith: "anchor" },
  ]);
});

test("gain-zero candidates are skipped without refusal entries", () => {
  const cover = catalogBook("cover", 70);
  const zextra = catalogBook("zextra", 71);
  const result = selectCitationSources([
    { book: zextra, edges: [{ rowIndex: 0, componentId: "cpu" }] },
    { book: cover, edges: [{ rowIndex: 0, componentId: "cpu" }] },
  ], { bibliographyLines: [], bibliographyBooks: [] });
  assert.deepEqual([...result.selected.keys()], [cover.id]);
  assert.deepEqual(result.refusals, []);
});

test("week scope accepts an addition into a combined registry below the 30-entry allowance", () => {
  // 16 combined registry lines: a bibliography-derived limit of 9 must not
  // refuse a supported addition that the week-scope allowance (30) admits.
  const anchor = catalogBook("anchor", 80);
  const others = Array.from({ length: 15 }, (_, i) => catalogBook(`other${i}`, 100 + i));
  const lines = [anchor, ...others].map(canonicalCitation);
  const newcomer = catalogBook("newcomer", 90);
  const result = selectCitationSources([{ book: newcomer, edges: [{ rowIndex: 0, componentId: "cpu" }] }],
    { bibliographyLines: lines, bibliographyBooks: [anchor, ...others], referenceLimit: 9, weekScope: true });
  assert.deepEqual([...result.selected.keys()], [newcomer.id]);
  assert.deepEqual(result.additions, [canonicalCitation(newcomer)]);
  assert.deepEqual(result.refusals, []);
});

test("bibliography scope still refuses an addition above the 15-entry cap", () => {
  const books = Array.from({ length: 16 }, (_, i) => catalogBook(`full${i}`, 120 + i));
  const lines = books.map(canonicalCitation);
  const newcomer = catalogBook("newcomer2", 140);
  const result = selectCitationSources([{ book: newcomer, edges: [{ rowIndex: 0, componentId: "cpu" }] }],
    { bibliographyLines: lines, bibliographyBooks: books, referenceLimit: 15 });
  assert.deepEqual([...result.selected.keys()], []);
  assert.deepEqual(result.refusals.map(refusal => refusal.reason), ["additions_disallowed"]);
});

// Refusal messages name the rejected line, the guard's own resolution result
// and the permitted selection. These drive the real scoped finalizer with a
// stubbed planner so the refusal is deterministic (no model, no network).
const { finalizeScopedCitationGroups } = require("../src/modules/ai/generation/reference-postprocess");
const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
const { citationCellHash, catalogSourceFingerprint } = require("../src/modules/ai/references/topic-citation-bindings");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");
const bookLookup = require("../src/modules/book-lookup");
const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");

// One weekly row whose cell cites `books`; the planner binding is fixed so the
// only gate under test is the refusal message or the partial-fulfillment
// question. Returns the finalize options and groups so a success test can
// inspect the structured question the finalizer attached.
async function runWeeklyCell({ row, books, options, catalog, plannerBooks = books }) {
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const baseline = { references: "", learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: "" }] };
  const rendered = books.map(composeCatalogCitation);
  const groups = [{ operation: "REFINE", targetSection: "learning_plan", authorization: { mode: "cells", cells: ["0:refs"] },
    changes: { 0: { refs: rendered.join("\n") } } }];
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  bookLookup.resolveCatalogCandidates = async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) =>
    catalog.filter(book => citationTexts.some(line => composeCatalogCitation(book) === line) ||
      bookIds.includes(book.id) || citationIds.some(id => id === `b:${book.id}`));
  const plannedRendered = plannerBooks.map(composeCatalogCitation);
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: { planWeeklyCitations: async rows => ({
    mappings: [{ contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_001", rowIndex: 0,
      topicField: "topic", topicHash: "a".repeat(24), topicText: rows[0].topic, classification: "instructional",
      topics: [{ id: "t1", text: rows[0].topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: rows[0].topic }] }],
      sources: plannerBooks.map(book => ({ kind: "catalog", sourceId: book.id, bookId: book.id, citationId: `b:${book.id}`,
        title: book.title, identityFingerprint: catalogSourceFingerprint(book), role: "credited",
        campus: book.sourceTags.includes("CSPC_LIBRARY"), inBibliography: false })),
      evidence: plannerBooks.map(book => ({ evidenceId: `e:${book.id}`, sourceId: book.id, basis: "catalog_title",
        contentHash: "c".repeat(64), text: book.title, locator: null })),
      assignments: plannerBooks.map(book => ({ componentId: "t1:c1", sourceId: book.id, evidenceId: `e:${book.id}`,
        basis: "catalog_title", method: "direct_phrase", quote: book.title })),
      gaps: plannerBooks.length < books.length
        ? [{ componentId: "t1:c1", phrase: rows[0].topic, status: "unsupported", reason: "no_supported_evidence" }] : [],
      status: "complete", citationCellHash: citationCellHash(plannedRendered.join("\n")), renderedCitations: plannedRendered,
      policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
      retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
    }], summary: {},
  }) } };
  try {
    if (row) await assert.rejects(finalizeScopedCitationGroups(groups, structuredClone(baseline), structure, options), row);
    else await finalizeScopedCitationGroups(groups, structuredClone(baseline), structure, options);
    return { options, groups };
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
}

// The finalizer annotates the options object with the question it produced;
// give each test its own so one case cannot leak into the next.
const weeklyOptions = () => ({ course: { title: "IT 1211" }, instruction: "Add the selected books to Weeks 5-6 of the Learning Plan.",
  citationRequest: defaultCitationRequest() });

test("a partial weekly match succeeds with the supported citations and a structured unsupported-selection question", async () => {
  const matched = catalogBook("matched", 26270, { title: "Supported Networking Book" });
  const unsupported = catalogBook("unsupported", 26271, { title: "Unsupported Networking Book" });
  const { options, groups } = await runWeeklyCell({ books: [matched, unsupported], catalog: [matched, unsupported],
    // The planner is told only the supported record; the reviewer refuses the
    // other, so the finalizer sees 2 requested lines against 1 matched source.
    plannerBooks: [matched], options: weeklyOptions() });
  const question = options.partialFulfillment?.question;
  assert.ok(question, "a structured question is attached to the successful finalization");
  assert.equal(question.kind, "unsupported_selection");
  assert.deepEqual(question.bookIds, [unsupported.id], "only the unmatched book is named as unsupported");
  assert.deepEqual(question.supportedBookIds, [matched.id], "the matched book is named as supported");
  assert.equal(question.reason, "requested_addition_count_unmet");
  assert.deepEqual(question.options, ["exclude", "move_to_additional"]);
  assert.equal(question.titles[unsupported.id], unsupported.title);
  assert.ok(Array.isArray(question.lines), "requested lines are carried as display-only data");
  assert.deepEqual(groups[0].metadata.clarification, question, "the question is attached to the proposal group");
  assert.equal(groups[0].metadata.referenceMapping[0].sources.length, 1, "the proposal contains only the supported citation");
  assert.equal(groups[0].changes[0].refs, composeCatalogCitation(matched), "the proposed cell excludes the unsupported line");
});

test("a partial weekly match removes the unsupported line from a document-operation payload", () => {
  const { stripUnsupportedOperationLines } = require("../src/modules/ai/generation/reference-postprocess");
  const matched = catalogBook("matched-op", 26280, { title: "Supported OP Book" });
  const unsupported = catalogBook("unsupported-op", 26281, { title: "Unsupported OP Book" });
  const supportedLine = composeCatalogCitation(matched);
  const unsupportedLine = composeCatalogCitation(unsupported);
  const changes = { values: [{ operationId: "op1", value: { text: `${supportedLine}\n${unsupportedLine}`, marks: [] } }] };
  stripUnsupportedOperationLines(changes, [supportedLine], [supportedLine, unsupportedLine]);
  assert.equal(changes.values[0].value.text, supportedLine, "the operation payload contains only the supported citation");
  assert.ok(!changes.values[0].value.text.includes(unsupportedLine), "the unsupported line is not inserted by the proposal");
  // Plain-string values (non-rich cells) are rewritten too.
  const plain = { values: [{ operationId: "op2", value: `${supportedLine}\n${unsupportedLine}` }] };
  stripUnsupportedOperationLines(plain, [supportedLine], [supportedLine, unsupportedLine]);
  assert.equal(plain.values[0].value, supportedLine);
  // A full match leaves the payload untouched.
  const full = { values: [{ operationId: "op3", value: { text: `${supportedLine}\n${unsupportedLine}`, marks: [] } }] };
  stripUnsupportedOperationLines(full, [supportedLine, unsupportedLine], [supportedLine, unsupportedLine]);
  assert.equal(full.values[0].value.text, `${supportedLine}\n${unsupportedLine}`);
});

test("a hydrated proposal exposes the persisted clarification without a new column", () => {
  const { fromRecord } = require("../src/modules/ai/generation/proposal-service");
  const question = {
    kind: "unsupported_selection",
    bookIds: ["unsupported"],
    supportedBookIds: ["matched"],
    reason: "requested_addition_count_unmet",
    options: ["exclude", "move_to_additional"],
    titles: { unsupported: "Unsupported Networking Book" },
    lines: [],
  };
  const record = {
    id: "prop_hydrated", syllabusId: "draft", actorId: "instructor", requestId: null,
    contractVersion: 3, status: "PROPOSED", promptVersion: null, model: null,
    baseUpdatedAt: new Date().toISOString(), standardsRevision: null, templateHash: null,
    courseHash: null, contextHash: null,
    groups: JSON.stringify([{ id: "g1", targetSection: "learning_plan", metadata: { clarification: question } }]),
    appliedGroupIds: null, receipt: null, expiresAt: new Date().toISOString(), createdAt: new Date().toISOString(),
  };
  const proposal = fromRecord(record);
  assert.deepEqual(proposal.clarification, question, "the question survives the DB round-trip on the proposal itself");
  assert.deepEqual(proposal.groups[0].metadata.clarification, question);
  // A malformed stored shape must never reach the renderer as a valid question.
  record.groups = JSON.stringify([{ metadata: { clarification: { ...question, options: ["include_anyway"] } } }]);
  assert.equal(fromRecord(record).clarification, undefined);
});

test("a zero-match weekly count shortfall still refuses with the specific count message", async () => {
  const unsupported = catalogBook("unsupported", 26271, { title: "Unsupported Networking Book" });
  await runWeeklyCell({ row: error => {
    assert.equal(error.status, 422);
    assert.match(error.message, /^Weeks 5-6 \(row 1\): 1 citation was requested but only 0 could be matched/);
    assert.match(error.message, /No requested citation could be matched to supported evidence\./);
    assert.match(error.message, /The evidence review recorded: no supported evidence\./);
    assert.match(error.message, /Your saved content has not changed\.$/);
    return true;
  }, books: [unsupported], catalog: [unsupported], plannerBooks: [], options: weeklyOptions() });
});

test("a full weekly match succeeds with no question attached", async () => {
  const first = catalogBook("first", 26272, { title: "First Networking Book" });
  const second = catalogBook("second", 26273, { title: "Second Networking Book" });
  const { options, groups } = await runWeeklyCell({ books: [first, second], catalog: [first, second],
    plannerBooks: [first, second], options: weeklyOptions() });
  assert.equal(options.partialFulfillment, undefined, "no partial-fulfillment question on a full match");
  assert.equal(groups[0].metadata.clarification, undefined);
  assert.deepEqual(groups[0].metadata.referenceMapping[0].sources.map(source => source.bookId), [first.id, second.id]);
});

test("an exclusive weekly refusal names the week, the rejected line, the reason and the permitted title", async () => {
  const selected = catalogBook("packet-tracer", 26252, { title: "Cisco Packet Tracer Implementation",
    authors: [{ name: "Jena, S. R." }], sourceTags: ["OPEN_ALEX"], sourceUrls: ["https://doi.org/10.5281/zenodo.8041398"] });
  const fresh = catalogBook("unselected", 26253, { title: "Data Communications and Networking Handbook",
    authors: [{ name: "Caro, Dick" }] });
  const line = composeCatalogCitation(fresh);
  await runWeeklyCell({ row: error => {
    assert.equal(error.status, 422);
    assert.match(error.message, /^Weeks 5-6 \(row 1\): the newly added citation /);
    assert.ok(error.message.includes(line), "the rejected line is quoted verbatim");
    assert.ok(error.message.includes(`it resolves to "${fresh.title}", which is not in the instructor-selected books`));
    assert.ok(error.message.includes(`The instructor-selected books are "${selected.title}".`));
    assert.ok(error.message.endsWith("No content was changed."));
    return true;
  }, books: [fresh], catalog: [selected, fresh],
  options: { course: { title: "IT 1211" }, instruction: "Add the selected books to Weeks 5-6 of the Learning Plan.",
    citationRequest: defaultCitationRequest(), exclusiveBooks: true, priorityBooks: [selected] } });
});

test("an exclusive weekly refusal says when the rejected line's identity could not be resolved", async () => {
  const selected = catalogBook("packet-tracer", 26252, { title: "Cisco Packet Tracer Implementation",
    authors: [{ name: "Jena, S. R." }], sourceTags: ["OPEN_ALEX"], sourceUrls: ["https://doi.org/10.5281/zenodo.8041398"] });
  const invented = "Invented, A. 2021. A book nobody verified. Nowhere Press.";
  await runWeeklyCell({ row: error => {
    assert.equal(error.status, 422);
    assert.ok(error.message.includes(invented), "the unresolved line is quoted verbatim");
    assert.match(error.message, /was refused because its identity could not be resolved to a catalog record/);
    assert.ok(error.message.includes(`The instructor-selected books are "${selected.title}".`));
    return true;
  }, books: [{ ...selected, id: "invented", title: "A book nobody verified", publishYear: 2021,
    authors: [{ name: "Invented, A." }], publisher: "Nowhere Press", sourceUrls: [] }], catalog: [selected],
  options: { course: { title: "IT 1211" }, instruction: "Add the selected books to Weeks 5-6 of the Learning Plan.",
    citationRequest: defaultCitationRequest(), exclusiveBooks: true, priorityBooks: [selected] } });
});

test("a weekly exactness refusal names the unresolved line and the row", async () => {
  const invented = "Invented, A. 2021. A book nobody verified. Nowhere Press.";
  await runWeeklyCell({ row: error => {
    assert.equal(error.status, 422);
    assert.match(error.message, /^Weeks 5-6 \(row 1\): the citation "/);
    assert.ok(error.message.includes(invented), "the unresolved line is quoted verbatim");
    assert.match(error.message, /was refused because its identity could not be resolved to a catalog record\./);
    assert.match(error.message, /Select distinct, exactly identified catalog or verified non-book sources\./);
    return true;
  }, books: [{ id: "invented", title: "A book nobody verified", publishYear: 2021, publisher: "Nowhere Press",
    authors: [{ name: "Invented, A." }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] }], catalog: [],
  options: { course: { title: "IT 1211" }, instruction: "Add the selected books to Weeks 5-6 of the Learning Plan.",
    citationRequest: defaultCitationRequest() } });
});

test("a weekly exactness refusal names a duplicated identity", async () => {
  const book = catalogBook("dup", 26260, { title: "Duplicate Identity Book" });
  // The planner is told the cell cites the record twice; the finalizer's
  // exactness check refuses the repeated identity.
  const line = composeCatalogCitation(book);
  await runWeeklyCell({ row: error => {
    assert.equal(error.status, 422);
    assert.ok(error.message.includes(line), "the repeated line is quoted verbatim");
    assert.ok(error.message.includes(`repeats "${book.title}", which the same weekly cell already cites`));
    assert.match(error.message, /each source may appear only once/);
    return true;
  }, books: [book, book], catalog: [book],
  options: { course: { title: "IT 1211" }, instruction: "Add the selected books to Weeks 5-6 of the Learning Plan.",
    citationRequest: defaultCitationRequest() } });
});
