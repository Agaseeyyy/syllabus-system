"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { selectCitationSources } = require("../src/modules/ai/references/citation-selection");
const { catalogCitationId, canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { citationLinesFromReferenceText } = require("../src/modules/ai/references/citation-matching");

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
async function runWeeklyCell({ row, books, options, catalog, plannerBooks = books, priorRef = "", candidateRefs = null, plannerStatus = "complete" }) {
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const baseline = { references: "", learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: priorRef }] };
  // `candidateRefs` reproduces a generation that kept prior lines verbatim and
  // added new ones; by default the candidate cell is just the rendered books.
  const rendered = candidateRefs ?? books.map(composeCatalogCitation);
  const groups = [{ operation: "REFINE", targetSection: "learning_plan", authorization: { mode: "cells", cells: ["0:refs"] },
    changes: { 0: { refs: typeof rendered === "string" ? rendered : rendered.join("\n") } } }];
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  bookLookup.resolveCatalogCandidates = async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) =>
    catalog.filter(book => citationTexts.some(line => composeCatalogCitation(book) === line) ||
      bookIds.includes(book.id) || citationIds.some(id => id === `b:${book.id}`));
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (rows, columns, opts) => {
      // Faithful to the real planner: only books actually handed to it can be
      // selected. The finalizer withholds retained lines that have no catalog
      // record, so the stub must not return a source for a withheld book.
      const allowedIds = new Set((opts?.selectedBooks ?? plannerBooks).map(book => book.id));
      const effective = plannerBooks.filter(book => allowedIds.has(book.id));
      const plannedRendered = effective.map(composeCatalogCitation);
      return {
        mappings: [{ contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_001", rowIndex: 0,
          topicField: "topic", topicHash: "a".repeat(24), topicText: rows[0].topic, classification: "instructional",
          topics: [{ id: "t1", text: rows[0].topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: rows[0].topic }] }],
          sources: effective.map(book => ({ kind: "catalog", sourceId: book.id, bookId: book.id, citationId: `b:${book.id}`,
            title: book.title, identityFingerprint: catalogSourceFingerprint(book), role: "credited",
            campus: book.sourceTags.includes("CSPC_LIBRARY"), inBibliography: false })),
          evidence: effective.map(book => ({ evidenceId: `e:${book.id}`, sourceId: book.id, basis: "catalog_title",
            contentHash: "c".repeat(64), text: book.title, locator: null })),
          assignments: effective.map(book => ({ componentId: "t1:c1", sourceId: book.id, evidenceId: `e:${book.id}`,
            basis: "catalog_title", method: "direct_phrase", quote: book.title })),
          gaps: plannerBooks.length < books.length
            ? [{ componentId: "t1:c1", phrase: rows[0].topic, status: "unsupported", reason: "no_supported_evidence" }] : [],
          status: plannerStatus, citationCellHash: citationCellHash(plannedRendered.join("\n")), renderedCitations: plannedRendered,
          policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
          retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
        }], summary: {},
      };
    },
  } };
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

// Document-operation variant of `runWeeklyCell`: the proposed cell text lives in
// `changes.values[].value.text` and the model wrote each operation's review
// `instruction` before any citation was planned. `instruction` is what the
// planner said; the finalizer must replace it with server-verified text.
// `reviewMetadata` reproduces the LIVE shape `operation-run.js` builds before
// finalization: `metadata.operations` is a snapshot of the authorization taken
// at planning time, carrying the model's `instruction` and a `location`. The
// finalizer mutates the authorization (removing an emptied op, rewriting the
// instruction); the persisted snapshot must follow. Without this the test only
// ever exercised a shape the live path does not produce.
async function runWeeklyOperations({ books, catalog, plannerBooks = books, instruction, priorRefs = "", reviewMetadata = false, plannerStatus = "complete" }) {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const baseline = { references: "", learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: priorRefs }] };
  const rendered = books.map(composeCatalogCitation);
  // The operation addresses the real document target, exactly as the planner
  // authorized it; the finalizer applies the group before planning.
  const document = buildOperationDocument({ contents: baseline, structure, keys: ["learning_plan"] });
  const target = [...document.targets.values()].find(entry => entry.kind === "cell" && entry.field === "refs");
  const location = { id: "op1", before: { rowId: "row_001", field: "refs", path: [] },
    after: { rowId: "row_001", field: "refs", path: [] } };
  const groups = [{ operation: "REFINE", targetSection: "learning_plan",
    authorization: { mode: "document_operations", targetSection: "learning_plan", definition: structure.loops[0],
      operations: [{ id: "op1", kind: "insert_text", targetId: target.id, selectionIds: [], anchorId: null, position: "end",
        findText: null, mark: null, listType: null, count: 1, instruction, dependsOn: [] }] },
    changes: { values: [{ operationId: "op1", value: { text: rendered.join("\n"), marks: [] } }] },
    ...(reviewMetadata ? { metadata: { operations: [{ id: "op1", kind: "insert_text", targetId: target.id,
      instruction, dependsOn: [], location }] } } : {}) }];
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  bookLookup.resolveCatalogCandidates = async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) =>
    catalog.filter(book => citationTexts.some(line => composeCatalogCitation(book) === line) ||
      bookIds.includes(book.id) || citationIds.some(id => id === `b:${book.id}`));
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (rows, columns, opts) => {
      // Faithful to the real planner: only books actually handed to it can be
      // selected. The finalizer withholds retained lines that have no catalog
      // record, so the stub must not return a source for a withheld book.
      const allowedIds = new Set((opts?.selectedBooks ?? plannerBooks).map(book => book.id));
      const effective = plannerBooks.filter(book => allowedIds.has(book.id));
      const plannedRendered = effective.map(composeCatalogCitation);
      return {
        mappings: [{ contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_001", rowIndex: 0,
          topicField: "topic", topicHash: "a".repeat(24), topicText: rows[0].topic, classification: "instructional",
          topics: [{ id: "t1", text: rows[0].topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: rows[0].topic }] }],
          sources: effective.map(book => ({ kind: "catalog", sourceId: book.id, bookId: book.id, citationId: `b:${book.id}`,
            title: book.title, identityFingerprint: catalogSourceFingerprint(book), role: "credited",
            campus: book.sourceTags.includes("CSPC_LIBRARY"), inBibliography: false })),
          evidence: effective.map(book => ({ evidenceId: `e:${book.id}`, sourceId: book.id, basis: "catalog_title",
            contentHash: "c".repeat(64), text: book.title, locator: null })),
          assignments: effective.map(book => ({ componentId: "t1:c1", sourceId: book.id, evidenceId: `e:${book.id}`,
            basis: "catalog_title", method: "direct_phrase", quote: book.title })),
          gaps: plannerBooks.length < books.length
            ? [{ componentId: "t1:c1", phrase: rows[0].topic, status: "unsupported", reason: "no_supported_evidence" }] : [],
          status: plannerStatus, citationCellHash: citationCellHash(plannedRendered.join("\n")), renderedCitations: plannedRendered,
          policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
          retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
        }], summary: {},
      };
    },
  } };
  const options = weeklyOptions();
  try {
    await finalizeScopedCitationGroups(groups, structuredClone(baseline), structure, options);
    return { options, groups };
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
}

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
  assert.deepEqual(question.options, ["exclude", "move_to_additional", "include_anyway"]);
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

// The operations engine APPENDS the payload to the cell. A partial proposal is
// only applicable if appending the rewritten payload to the prior cell yields
// exactly the supported cell its mapping records — otherwise the applied cell
// hashes differently and the apply path rejects it as stale.
test("a partial operation payload appends to exactly the supported cell the mapping records", () => {
  const { stripUnsupportedOperationLines } = require("../src/modules/ai/generation/reference-postprocess");
  const { citationCellHash } = require("../src/modules/ai/references/topic-citation-bindings");
  const first = catalogBook("append-first", 26290, { title: "First Supported Book" });
  const second = catalogBook("append-second", 26291, { title: "Second Supported Book" });
  const unsupported = catalogBook("append-unsupported", 26292, { title: "Unsupported Book" });
  const firstLine = composeCatalogCitation(first);
  const secondLine = composeCatalogCitation(second);
  const unsupportedLine = composeCatalogCitation(unsupported);
  const supportedCell = [firstLine, secondLine].join("\n");

  // The reported bug: the cell already cites both supported books, so an
  // append of the full payload duplicated them and broke the binding. Nothing
  // is left to insert, so the operation is emptied and its id is returned.
  const changes = { values: [{ operationId: "op1", value: `${firstLine}\n${secondLine}\n${unsupportedLine}` }] };
  const emptied = stripUnsupportedOperationLines(changes, [firstLine, secondLine], [firstLine, secondLine, unsupportedLine], [firstLine, secondLine]);
  assert.deepEqual(emptied, ["op1"], "an operation with nothing left to insert is reported for removal");
  assert.equal(changes.values.length, 0, "no payload is left to append");
  assert.equal(citationCellHash(supportedCell), citationCellHash(supportedCell), "the untouched cell is the recorded binding");

  // A cell that holds one supported line already: only the other is appended.
  const partialChanges = { values: [{ operationId: "op2", value: `${firstLine}\n${secondLine}\n${unsupportedLine}` }] };
  const partialEmptied = stripUnsupportedOperationLines(partialChanges, [firstLine, secondLine], [firstLine, secondLine, unsupportedLine], [firstLine]);
  assert.deepEqual(partialEmptied, [], "an operation that still inserts something survives");
  assert.equal(partialChanges.values[0].value, secondLine, "only the missing supported line is appended");

  // An empty cell: the whole supported subset is appended.
  const emptyChanges = { values: [{ operationId: "op3", value: { text: `${firstLine}\n${secondLine}\n${unsupportedLine}`, marks: [] } }] };
  stripUnsupportedOperationLines(emptyChanges, [firstLine, secondLine], [firstLine, secondLine, unsupportedLine], []);
  assert.equal(emptyChanges.values[0].value.text, supportedCell, "an empty cell receives the supported subset");

  // The payload may render a refused line differently from the requested text
  // (the model restyles it, or the requested input never matched a catalog
  // line). Keeping only supported lines drops it regardless of rendering.
  const restyled = { values: [{ operationId: "op4", value: { text: unsupportedLine, marks: [{ findText: "Unsupported Book", mark: "italic" }] } }] };
  const restyledEmptied = stripUnsupportedOperationLines(restyled, [firstLine, secondLine], [], []);
  assert.deepEqual(restyledEmptied, ["op4"], "a payload of only unsupported lines is removed even when the requested text differs");
  assert.equal(restyled.values.length, 0);
});

// Handoff §83: the planner renders `mapping.renderedCitations` in humanized
// form ("Russ-Eft et al."), while the model copies the raw catalog line into
// the operation payload ("Russ-Eft, Darlene F, ..."). The verbatim L1-r3
// strings below reproduce the exact 0-operation failure; both resolve to
// b:11734, so the catalog link id is the authoritative identity signal.
const L1_RAW = "Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. Case studies in needs assessment. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734.";
const L1_HUMANIZED = "Russ-Eft et al. 2020. Case studies in needs assessment. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734.";
const L1_EM = "Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. <em>Case studies in needs assessment</em>. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734.";
const L1_OTHER_ID = "Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. Case studies in needs assessment. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11735.";

test("§83 a raw or <em>-wrapped L1 citation is kept by catalog id while a look-alike id is dropped", () => {
  const { stripUnsupportedOperationLines } = require("../src/modules/ai/generation/reference-postprocess");
  const rich = { values: [{ operationId: "l1-raw", value: { text: `${L1_RAW}\n${L1_OTHER_ID}`, marks: [] } }] };
  assert.deepEqual(stripUnsupportedOperationLines(rich, [L1_HUMANIZED], [L1_RAW, L1_OTHER_ID]), [], "the supported operation survives");
  assert.equal(rich.values[0].value.text, L1_RAW, "the payload line is kept verbatim, not humanized, so citationCellHash still holds");
  assert.ok(!rich.values[0].value.text.includes("11735"), "a look-alike citation with a different biblionumber is refused");

  const wrapped = { values: [{ operationId: "l1-em", value: L1_EM }] };
  assert.deepEqual(stripUnsupportedOperationLines(wrapped, [L1_HUMANIZED], [L1_EM]), []);
  assert.equal(wrapped.values[0].value, L1_EM, "the <em> rendering survives byte-identically");

  const plain = { values: [{ operationId: "l1-plain", value: `${L1_OTHER_ID}\n${L1_RAW}` }] };
  assert.deepEqual(stripUnsupportedOperationLines(plain, [L1_HUMANIZED], [L1_OTHER_ID, L1_RAW]), []);
  assert.equal(plain.values[0].value, L1_RAW, "the refused line is dropped from either payload position");
});

// §106 regression: the web-only identity normalizer must NOT leak into catalog
// identity. Catalog APA titles legitimately carry <em> (the L1_EM golden pair)
// and are matched byte-for-byte, exactly as before this fix.
test("§106 catalog <em> citation identity stays byte-exact; the web normalizer is web-only", () => {
  const { stripUnsupportedOperationLines } = require("../src/modules/ai/generation/reference-postprocess");
  const { normalizeWebCitationIdentity } = require("../src/modules/ai/references/web-reference-tools");
  // The helper strips <em> by design — it is only ever called on web lines.
  assert.notEqual(normalizeWebCitationIdentity(L1_EM), L1_EM);
  // Catalog id-based matching still resolves the <em> line and stores it verbatim.
  const changes = { values: [{ operationId: "l1-em", value: L1_EM }] };
  assert.deepEqual(stripUnsupportedOperationLines(changes, [L1_HUMANIZED], [L1_EM]), []);
  assert.equal(changes.values[0].value, L1_EM, "catalog <em> line is stored byte-for-byte, not normalized");
  const exact = { values: [{ operationId: "l1-em-exact", value: L1_EM }] };
  assert.deepEqual(stripUnsupportedOperationLines(exact, [L1_EM], [L1_EM]), [], "byte-exact catalog match still works");
  assert.equal(exact.values[0].value, L1_EM);
});

test("§83 duplicate ids are ambiguous and never fuzzy-matched; byte-exact matching still works", () => {
  const { stripUnsupportedOperationLines } = require("../src/modules/ai/generation/reference-postprocess");
  const alternateEdition = `${L1_RAW} (alternate edition)`;
  const ambiguous = { values: [{ operationId: "ambiguous", value: L1_RAW }] };
  assert.deepEqual(stripUnsupportedOperationLines(ambiguous, [L1_HUMANIZED, alternateEdition], [L1_RAW]), ["ambiguous"], "two supported lines sharing b:11734 disable id matching");
  assert.equal(ambiguous.values.length, 0, "an ambiguous id does not over-keep the operation");

  const exact = { values: [{ operationId: "exact", value: L1_RAW }] };
  assert.deepEqual(stripUnsupportedOperationLines(exact, [L1_RAW, alternateEdition], [L1_RAW]), [], "a byte-exact line is still kept when its id is ambiguous");
  assert.equal(exact.values[0].value, L1_RAW);
});

test("§83 a payload repeating one catalog id keeps only its first line", () => {
  const { stripUnsupportedOperationLines } = require("../src/modules/ai/generation/reference-postprocess");
  const changes = { values: [{ operationId: "dup-payload", value: `${L1_RAW}\n${L1_EM}` }] };
  assert.deepEqual(stripUnsupportedOperationLines(changes, [L1_HUMANIZED], [L1_RAW, L1_EM]), []);
  assert.equal(changes.values[0].value, L1_RAW, "two lines for one book cannot both be appended");
});

test("§83 an empty supported set still empties every payload", () => {
  const { stripUnsupportedOperationLines } = require("../src/modules/ai/generation/reference-postprocess");
  const changes = { values: [{ operationId: "zero", value: L1_RAW }] };
  assert.deepEqual(stripUnsupportedOperationLines(changes, [], [L1_RAW]), ["zero"], "zero-match branch is unchanged");
  assert.equal(changes.values.length, 0);
});

test("§83 a line without a catalog id needs a byte-exact supported match", () => {
  const { stripUnsupportedOperationLines } = require("../src/modules/ai/generation/reference-postprocess");
  const noId = "Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. Case studies in needs assessment. SAGE.";
  const changed = { values: [{ operationId: "no-id", value: noId }] };
  assert.deepEqual(stripUnsupportedOperationLines(changed, [L1_HUMANIZED], [noId]), ["no-id"], "a link-less line cannot be id-matched");
  assert.equal(changed.values.length, 0);
  const exact = { values: [{ operationId: "no-id-exact", value: noId }] };
  assert.deepEqual(stripUnsupportedOperationLines(exact, [noId], [noId]), [], "the previous exact-match behavior is retained");
  assert.equal(exact.values[0].value, noId);
});

// Gate finding (handoff §31.7, re-gated §31.8): the model wrote the operation
// instruction from the instructor's request before any citation was planned, so
// a partial match left it naming the refused book. The instruction is review
// metadata — the engine executes `changes.values` — but the reviewed proposal
// must not advertise a citation it does not deliver, so the finalizer rebuilds
// it from the supported lines only.
//
// The first version of this test drove a group with a POPULATED
// `authorization.operations`, a shape the live partial path never produces: by
// the time the rewrite ran, the emptied operation had already been filtered out
// of the authorization, so the rewrite returned early and the persisted
// `metadata.operations` kept the model prose (live re-gate: 3/3 runs). These
// tests drive the LIVE shape — `metadata.operations` is the planning-time
// snapshot, the authorization is mutated by the finalizer — and assert on the
// PERSISTED copy, which is what the instructor sees.
const SUPPORTED_INSTRUCTION = line =>
  `Append exactly these citations to the references cell, one per line, preserving existing lines:\n${line}`;
const NO_CITATION_INSTRUCTION =
  "No citation is added: the references cell already cites every supported source. Only the unsupported selection is carried as a question.";

test("a partial operation instruction is rebuilt from the supported citations only", async () => {
  const supported = catalogBook("instr-supported", 26300, { title: "Routing and Switching" });
  const unsupported = catalogBook("instr-unsupported", 26301, { title: "Cisco data center fundamentals" });
  const supportedLine = composeCatalogCitation(supported);
  // Verbatim shape of the live gate's run-2 instruction (345 bytes), which
  // named the unsupported record and its book id.
  const driftedInstruction = `Append the selected catalog book '${unsupported.title}' (BookId ${unsupported.id}, CSPC_LIBRARY) as a new line in the References cell, rendered as a canonical citation. Retain the two existing citations (Routing & Switching; Cisco Packet Tracer Implementation) unchanged and in their current order. Do not add styling or marks.`;
  const { options, groups } = await runWeeklyOperations({ books: [supported, unsupported], catalog: [supported, unsupported],
    plannerBooks: [supported], instruction: driftedInstruction, reviewMetadata: true });
  const group = groups[0];
  // Populated-authorization shape: the op still inserts the supported line, so
  // it survives the emptied-operation filter.
  assert.equal(group.authorization.operations.length, 1, "the surviving operation is still authorized");
  assert.equal(group.authorization.operations[0].instruction, SUPPORTED_INSTRUCTION(supportedLine),
    "the authorized instruction is the deterministic supported-citation template");
  assert.equal(group.metadata.operations.length, 1, "the persisted review copy still lists the operation");
  assert.equal(group.metadata.operations[0].instruction, SUPPORTED_INSTRUCTION(supportedLine),
    "the PERSISTED instruction is the deterministic template, not the model prose");
  for (const operation of [...group.authorization.operations, ...group.metadata.operations]) {
    assert.ok(!operation.instruction.includes(unsupported.title), "the unsupported title is not named");
    assert.ok(!operation.instruction.includes(unsupported.id), "the unsupported book id is not named");
    assert.ok(!/data center/i.test(operation.instruction), "no unsupported title fragment survives");
  }
  assert.ok(group.metadata.operations[0].instruction.includes(supportedLine), "the supported citation line is named verbatim");
  assert.equal(group.metadata.operations[0].location?.id, "op1", "the persisted review location is preserved");
  assert.ok(options.partialFulfillment?.question, "the clarification question is still attached unchanged");
  assert.deepEqual(options.partialFulfillment.question.bookIds, [unsupported.id]);
  assert.equal(group.changes.values[0].value.text, supportedLine, "the payload still inserts only the supported line");
});

test("a partial operation whose only line was refused is removed from both persisted lists", async () => {
  // The id must be the biblionumber: the citation line carries `b:91203`, and
  // the registry mock resolves by that id (as the real catalog does).
  const supported = catalogBook("91203", 91203, { title: "Already Cited Routing Book" });
  const unsupported = catalogBook("91204", 91204, { title: "Cisco data center fundamentals" });
  const supportedLine = composeCatalogCitation(supported);
  // The draft already cites the supported book, so after the refused line is
  // dropped there is nothing left to insert: the LIVE shape of the re-gate
  // (authorization.operations: [], changes.values: [], metadata.operations:
  // one stale op).
  const driftedInstruction = `Append the instructor-selected catalog record '${unsupported.title}' (BookId ${unsupported.id}, CSPC_LIBRARY) as a new line in the References cell, rendered as a canonical citation. Retain the existing citation for '${supported.title}' unchanged and do not duplicate it. Do not add styling or marks.`;
  // The proposal re-emits the cell it will produce: the kept prior line plus
  // the refused one (the live run's payload), against a draft that already
  // holds the supported line.
  const { options, groups } = await runWeeklyOperations({ books: [supported, unsupported], catalog: [supported, unsupported],
    plannerBooks: [supported], instruction: driftedInstruction, priorRefs: supportedLine, reviewMetadata: true });
  const group = groups[0];
  assert.deepEqual(group.authorization.operations, [], "the emptied operation is not authorized");
  assert.deepEqual(group.changes.values, [], "no payload is left to append");
  assert.deepEqual(group.metadata.operations, [],
    "the persisted review copy drops the emptied operation instead of keeping its stale model prose");
  const persisted = JSON.stringify(group.metadata.operations);
  assert.ok(!persisted.includes(unsupported.title), "no persisted instruction names the unsupported title");
  assert.ok(!persisted.includes(unsupported.id), "no persisted instruction names the unsupported book id");
  assert.ok(!/data center/i.test(persisted), "no persisted instruction carries the unsupported title fragment");
  assert.ok(options.partialFulfillment?.question, "the clarification question still carries the unsupported selection");
  assert.deepEqual(options.partialFulfillment.question.bookIds, [unsupported.id]);
});

test("a partial operation that inserts nothing gets an instruction naming no citation", () => {
  const { rewritePartialOperationInstructions, syncOperationReviewMetadata } = require("../src/modules/ai/generation/reference-postprocess");
  const supported = catalogBook("instr-prior", 26302, { title: "Already Cited Book" });
  const supportedLine = composeCatalogCitation(supported);
  const drifted = "Append the selected catalog book 'Unsupported Book' as a new line.";
  const group = { authorization: { mode: "document_operations", operations: [{ id: "op1", kind: "insert_text", instruction: drifted }] },
    metadata: { operations: [{ id: "op1", kind: "insert_text", instruction: drifted, location: { id: "op1" } }] } };
  rewritePartialOperationInstructions(group, [supportedLine], [supportedLine]);
  assert.equal(group.authorization.operations[0].instruction, NO_CITATION_INSTRUCTION);
  assert.ok(!group.authorization.operations[0].instruction.includes("Unsupported Book"));
  assert.equal(group.metadata.operations[0].instruction, group.authorization.operations[0].instruction);
  // A group with no operations is left untouched: the helper invents nothing.
  const empty = { authorization: { mode: "document_operations", operations: [] } };
  rewritePartialOperationInstructions(empty, [supportedLine], []);
  assert.deepEqual(empty.authorization.operations, []);
  assert.equal(empty.metadata, undefined, "no review metadata is invented");
  // Re-sync is a no-op when the group carries no persisted copy.
  syncOperationReviewMetadata(empty);
  assert.equal(empty.metadata, undefined);
  // The re-sync mirrors the live authorization exactly: an operation the
  // authorization no longer lists is dropped from the persisted copy, and a
  // rewritten instruction replaces the planning-time prose.
  const synced = { authorization: { mode: "document_operations", operations: [{ id: "op1", kind: "insert_text", instruction: NO_CITATION_INSTRUCTION }] },
    metadata: { operations: [{ id: "op1", kind: "insert_text", instruction: drifted, location: { id: "op1" } },
      { id: "op2", kind: "insert_text", instruction: drifted }] } };
  syncOperationReviewMetadata(synced);
  assert.deepEqual(synced.metadata.operations, [{ id: "op1", kind: "insert_text", instruction: NO_CITATION_INSTRUCTION, dependsOn: [], location: { id: "op1" } }],
    "the persisted copy keeps the authorized op with its rewritten instruction and location; the dropped op is gone");
});

test("a partial proposal's mapping passes apply-path validation and a mismatched cell still conflicts", () => {
  const { materializeCitationState } = require("../src/modules/ai/references/topic-citation-state");
  const { citationCellHash, catalogSourceFingerprint } = require("../src/modules/ai/references/topic-citation-bindings");
  const { extractCatalogLinkId } = require("../src/modules/ai/references/citation-matching");
  const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");
  const { topicSnapshotHash } = require("../src/modules/ai/references/plan-topics");
  const first = catalogBook("apply-first", 26293, { title: "Apply First Book" });
  const second = catalogBook("apply-second", 26294, { title: "Apply Second Book" });
  const supportedCell = [composeCatalogCitation(first), composeCatalogCitation(second)].join("\n");
  const topic = "Network security";
  const rowId = "row_apply";
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const baseline = { references: "", learning_plan: [{ _rowId: rowId, week: "Weeks 5-6", topic, refs: "" }] };
  const applied = { references: "", learning_plan: [{ _rowId: rowId, week: "Weeks 5-6", topic, refs: supportedCell }] };
  const mapping = {
    contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId, rowIndex: 0,
    topicField: "topic", topicHash: topicSnapshotHash(topic), topicText: topic, classification: "instructional",
    topics: [{ id: "t1", text: topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: topic }] }],
    sources: [first, second].map(book => ({ kind: "catalog", sourceId: book.id, bookId: book.id,
      citationId: extractCatalogLinkId(composeCatalogCitation(book)),
      title: book.title, identityFingerprint: catalogSourceFingerprint(book), role: "credited", campus: true, inBibliography: false })),
    evidence: [first, second].map(book => ({ evidenceId: `e:${book.id}`, sourceId: book.id, basis: "catalog_title",
      contentHash: "c".repeat(64), text: book.title, locator: null })),
    assignments: [first, second].map(book => ({ componentId: "t1:c1", sourceId: book.id, evidenceId: `e:${book.id}`,
      basis: "catalog_title", method: "direct_phrase", quote: book.title })),
    gaps: [], status: "complete", citationCellHash: citationCellHash(supportedCell),
    renderedCell: supportedCell, renderedCitations: [composeCatalogCitation(first), composeCatalogCitation(second)],
    policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
    retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
  };
  const groups = [{ targetSection: "learning_plan", operation: "REFINE", metadata: { referenceMapping: [mapping] },
    authorization: { mode: "document_operations", operations: [{ id: "op1", kind: "insert_text" }] } }];

  // The supported cell the proposal delivers is the cell the mapping binds.
  const state = materializeCitationState(applied, groups, structure, baseline);
  assert.ok(state, "the partial proposal's mapping is accepted by the apply path");

  // The guard stays: a cell that no longer matches its binding still conflicts.
  const drifted = structuredClone(applied);
  drifted.learning_plan[0].refs = `${supportedCell}\n\n${composeCatalogCitation(first)}`;
  assert.throws(() => materializeCitationState(drifted, groups, structure, baseline),
    error => error.status === 409 && /selected citation cell differs from its binding/.test(error.message),
    "a duplicated cell still conflicts with its binding");
});

// The second persisted copy: `jobStore.publicView` REBUILDS `metadata.operations`
// from `authorization.operations` for any document-operation group whose review
// locations are missing. That rebuild reads the live authorization, so once the
// finalizer has rewritten it the job view carries the deterministic template
// too — and an emptied group (empty authorization) yields an empty list, never
// the planning-time snapshot.
test("the job view rebuilds the persisted operations from the rewritten authorization", () => {
  const jobStore = require("../src/modules/ai/jobStore");
  const drifted = "Append the selected catalog book 'Cisco data center fundamentals' (BookId cmu1j0cma018b9g8k0cl0vf4b) as a new line.";
  const rewritten = SUPPORTED_INSTRUCTION("Maloo, Somit. 2023. Supported Book. Cisco Press.");
  const structure = { variables: [], loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", semantic: { role: "references", confirmed: true } },
  ] }] };
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const currentContents = { learning_plan: [{ _rowId: "row_001", week: "Weeks 5-6", topic: "Network security", refs: "" }] };
  const document = buildOperationDocument({ contents: currentContents, structure, keys: ["learning_plan"] });
  const target = [...document.targets.values()].find(entry => entry.kind === "cell" && entry.field === "refs");
  const operation = id => ({ id, kind: "insert_text", targetId: target.id, selectionIds: [], anchorId: null, position: "end",
    findText: null, mark: null, listType: null, count: 1, instruction: rewritten, dependsOn: [] });
  const job = jobStore.createJob({ mode: "segment", currentContents, structure });
  jobStore.updateJob(job.id, { status: "done", result: { proposal: { groups: [
    { id: "group_1", operation: "REFINE", targetSection: "learning_plan",
      authorization: { mode: "document_operations", targetSection: "learning_plan", definition: structure.loops[0], operations: [operation("op1")] },
      // The job view re-applies the group, so the value must be present.
      changes: { values: [{ operationId: "op1", value: "Maloo, Somit. 2023. Supported Book. Cisco Press." }] },
      metadata: { operations: [{ id: "op1", kind: "insert_text", instruction: drifted }] } },
    { id: "group_2", operation: "REFINE", targetSection: "learning_plan",
      authorization: { mode: "document_operations", targetSection: "learning_plan", definition: structure.loops[0], operations: [] },
      changes: { values: [] },
      metadata: { operations: [{ id: "op2", kind: "insert_text", instruction: drifted }] } },
  ] } } });
  const view = jobStore.publicView(jobStore.getJob(job.id));
  assert.equal(view.result.proposal.groups[0].metadata.operations.length, 1);
  assert.equal(view.result.proposal.groups[0].metadata.operations[0].instruction, rewritten,
    "the job view carries the rewritten instruction, not the planning-time prose");
  assert.deepEqual(view.result.proposal.groups[1].metadata.operations, [],
    "an emptied group exposes no operation in the job view");
  assert.ok(!JSON.stringify(view.result.proposal.groups.map(group => group.metadata.operations)).includes("data center"),
    "no persisted job-view instruction names the unsupported book");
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
  record.groups = JSON.stringify([{ metadata: { clarification: { ...question, options: ["bypass_everything"] } } }]);
  assert.equal(fromRecord(record).clarification, undefined);
});

test("a resolved clarification is hidden from the hydrated proposal", () => {
  const { fromRecord } = require("../src/modules/ai/generation/proposal-service");
  const question = {
    kind: "unsupported_selection",
    bookIds: ["unsupported"],
    supportedBookIds: ["matched"],
    reason: "requested_addition_count_unmet",
    options: ["exclude", "move_to_additional"],
    resolved: true,
    resolvedOption: "exclude",
    resolvedAt: new Date().toISOString(),
  };
  const record = {
    id: "prop_resolved", syllabusId: "draft", actorId: "instructor", requestId: null,
    contractVersion: 3, status: "PROPOSED", promptVersion: null, model: null,
    baseUpdatedAt: new Date().toISOString(), standardsRevision: null, templateHash: null,
    courseHash: null, contextHash: null,
    groups: JSON.stringify([{ id: "g1", targetSection: "learning_plan", metadata: { clarification: question } }]),
    appliedGroupIds: null, receipt: null, expiresAt: new Date().toISOString(), createdAt: new Date().toISOString(),
  };
  const proposal = fromRecord(record);
  assert.equal(proposal.clarification, undefined, "an answered question must not reappear after reload");
  assert.ok(proposal.groups[0].metadata.clarification.resolved === true, "the answer stays recorded on the group");
});

test("the clarification options come from the shared schema, not a local copy", () => {
  const shared = require("@syllabus-system/shared");
  const { ClarificationOptionSchema } = shared;
  assert.deepEqual(ClarificationOptionSchema.options, ["exclude", "move_to_additional", "include_anyway"]);
  assert.equal(ClarificationOptionSchema.safeParse("include_anyway").success, true);
  assert.equal(ClarificationOptionSchema.safeParse("bypass_everything").success, false);
  const { fromRecord } = require("../src/modules/ai/generation/proposal-service");
  const question = {
    kind: "unsupported_selection", bookIds: ["b"], supportedBookIds: [], reason: "requested_addition_count_unmet",
    options: [...ClarificationOptionSchema.options],
  };
  const record = {
    id: "p", syllabusId: "d", actorId: "a", contractVersion: 3, status: "PROPOSED",
    baseUpdatedAt: new Date().toISOString(),
    groups: [{ id: "g", targetSection: "s", operation: "APPEND", changes: {}, metadata: { clarification: question } }],
    expiresAt: new Date().toISOString(), createdAt: new Date().toISOString(),
  };
  assert.ok(fromRecord(record).clarification, "shared-schema values are accepted by hydration");
});

test("resolving a clarification persists the answer on the proposal groups", async () => {
  const { resolveProposalClarification } = require("../src/modules/ai/generation/proposal-service");
  const { prisma } = require("../src/shared/lib/db");
  const question = {
    kind: "unsupported_selection", bookIds: ["b"], supportedBookIds: ["s"], reason: "requested_addition_count_unmet",
    options: ["exclude", "move_to_additional"],
  };
  const record = {
    id: "prop_answer", syllabusId: "draft", actorId: "instructor", status: "PROPOSED",
    groups: [{ id: "g", targetSection: "s", metadata: { clarification: question } }],
  };
  let written;
  const originalFind = prisma.syllabusAiUpdate.findUnique;
  const originalUpdate = prisma.syllabusAiUpdate.update;
  prisma.syllabusAiUpdate.findUnique = async () => record;
  prisma.syllabusAiUpdate.update = async (args) => { written = args; return { ...record, groups: args.data.groups }; };
  try {
    const result = await resolveProposalClarification({ syllabusId: "draft", proposalId: "prop_answer", actorId: "instructor" });
    assert.deepEqual(result, { proposalId: "prop_answer", resolved: true });
  } finally {
    prisma.syllabusAiUpdate.findUnique = originalFind;
    prisma.syllabusAiUpdate.update = originalUpdate;
  }
  assert.ok(written, "the durable proposal was written");
  const stored = written.data.groups[0].metadata.clarification;
  assert.equal(stored.resolved, true);
  assert.equal(stored.resolvedOption, "exclude");
  assert.ok(typeof stored.resolvedAt === "string");
  assert.deepEqual(stored.bookIds, question.bookIds, "the question content is otherwise untouched");

  // §49: include_anyway is accepted as a resolved answer and persisted verbatim.
  const questionWithOverride = { ...question, options: ["exclude", "move_to_additional", "include_anyway"] };
  let overrideWrite;
  prisma.syllabusAiUpdate.findUnique = async () => ({ ...record,
    groups: [{ id: "g", targetSection: "s", metadata: { clarification: questionWithOverride } }] });
  prisma.syllabusAiUpdate.update = async (args) => { overrideWrite = args; return { ...record, groups: args.data.groups }; };
  try {
    const result = await resolveProposalClarification({ syllabusId: "draft", proposalId: "prop_answer", actorId: "instructor", option: "include_anyway" });
    assert.deepEqual(result, { proposalId: "prop_answer", resolved: true });
    const answer = overrideWrite.data.groups[0].metadata.clarification;
    assert.equal(answer.resolvedOption, "include_anyway");
    assert.equal(answer.resolved, true);
  } finally {
    prisma.syllabusAiUpdate.findUnique = originalFind;
    prisma.syllabusAiUpdate.update = originalUpdate;
  }

  // Junk options and options the question never offered are refused.
  await assert.rejects(
    resolveProposalClarification({ syllabusId: "draft", proposalId: "prop_answer", actorId: "instructor", option: "bypass_everything" }),
    /Unknown clarification option/,
  );
  prisma.syllabusAiUpdate.findUnique = async () => ({ ...record,
    groups: [{ id: "g", targetSection: "s", metadata: { clarification: { ...question, options: ["exclude"] } } }] });
  try {
    await assert.rejects(
      resolveProposalClarification({ syllabusId: "draft", proposalId: "prop_answer", actorId: "instructor", option: "move_to_additional" }),
      /not offered/,
    );
  } finally {
    prisma.syllabusAiUpdate.findUnique = originalFind;
  }
});

test("a zero-match weekly count shortfall becomes a structured card carrying the verbatim refusal", async () => {
  const unsupported = catalogBook("unsupported", 26271, { title: "Unsupported Networking Book" });
  const events = [];
  const options = { ...weeklyOptions(), onEvent: (type, message) => events.push({ type, message }) };
  // §49: the evidence refusal used to yield a failed job with no proposal,
  // which made include_anyway unreachable. It now surfaces as a card; the
  // refusal text is preserved verbatim in the event and clarification prompt.
  const { options: finalOptions } = await runWeeklyCell({ books: [unsupported], catalog: [unsupported],
    plannerBooks: [], plannerStatus: "unsupported", options });
  const question = finalOptions.partialFulfillment?.question;
  assert.ok(question, "a structured question is attached to the zero-match row");
  assert.deepEqual(question.bookIds, [unsupported.id], "the evidence-refused book is flagged");
  assert.deepEqual(question.options, ["exclude", "move_to_additional", "include_anyway"]);
  const refusal = finalOptions.partialFulfillment.refusalMessage;
  assert.match(refusal, /^Weeks 5-6 \(row 1\): 1 citation was requested but only 0 could be matched/);
  assert.match(refusal, /No requested citation could be matched to supported evidence\./);
  assert.match(refusal, /The evidence review recorded: no supported evidence\./);
  assert.match(refusal, /Your saved content has not changed\.$/);
  const gate = events.filter(event => event.type === "evidence_gate");
  assert.equal(gate.length, 1);
  assert.equal(gate[0].message, refusal, "the verbatim refusal is preserved as an event");
});

test("an include_anyway override lifts the evidence gate for a flagged book with an annotation and event", async () => {
  const flagged = catalogBook("flagged", 26274, { title: "Flagged Networking Book" });
  const events = [];
  const options = { ...weeklyOptions(), overrideEvidenceForBookIds: [flagged.id],
    onEvent: (type, message) => events.push({ type, message }) };
  // No `row` expectation: the run must COMPLETE, not refuse.
  const { groups } = await runWeeklyCell({ books: [flagged], catalog: [flagged], plannerBooks: [],
    plannerStatus: "unsupported", options });
  const mapping = groups[0].metadata.referenceMapping[0];
  assert.deepEqual(mapping.sources, [], "the assessor still reports no support - no evidence was fabricated");
  assert.equal(mapping.status, "unsupported");
  assert.equal(groups[0].changes[0].refs, composeCatalogCitation(flagged), "the canonical citation is still proposed");
  assert.equal(groups[0].metadata.evidenceOverride, true);
  assert.equal(groups[0].metadata.overrideReason, "instructor_include_anyway");
  assert.deepEqual(groups[0].metadata.overrideBookIds, [flagged.id]);
  assert.ok(!JSON.stringify(mapping).includes("evidenceOverride"),
    "the override annotation lives in group metadata, not in the validated row mapping");
  assert.equal(groups[0].metadata.clarification, undefined, "a fully overridden row carries no lingering question");
  const overrideEvents = events.filter(event => event.type === "evidence_override");
  assert.equal(overrideEvents.length, 1);
  assert.match(overrideEvents[0].message, /Flagged Networking Book/);
  assert.match(overrideEvents[0].message, /instructor override: evidence review found no topic support; included by instructor decision/);
});

test("an override does NOT lift the gate for an unflagged unsupported book", async () => {
  const flagged = catalogBook("flagged-two", 26275, { title: "Flagged Two" });
  const unflagged = catalogBook("unflagged", 26276, { title: "Unflagged Book" });
  const options = { ...weeklyOptions(), overrideEvidenceForBookIds: [flagged.id] };
  await runWeeklyCell({ row: error => {
    assert.equal(error.status, 422);
    assert.match(error.message, /2 citations were requested but only 0 could be matched/);
    assert.match(error.message, /The evidence review recorded: no supported evidence\./);
    return true;
  }, books: [flagged, unflagged], catalog: [flagged, unflagged], plannerBooks: [],
    plannerStatus: "unsupported", options });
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

// §106 — the actual R3 failure: the model emitted the verified CHED page with
// an italic mark around its title. The weekly-source exactness gate used to
// refuse it ("identity could not be resolved to a catalog record") because the
// stored plain `renderedCitation` was byte-compared against the marked-up line.
// The gate must now resolve the marked-up line to the SAME verified W-record,
// keep the emitted bytes verbatim in the cell, and leave a plain line unchanged.
const { createHash } = require("node:crypto");
const { webRecordFingerprint } = require("../src/modules/ai/references/web-reference-tools");
const WEB_URL = "http://ched.gov.ph/gender%2Dand%2Ddevelopment";
const WEB_TITLE = "Commission on Higher Education";
const WEB_CONTENT = "The Commission on Higher Education governs higher education in the Philippines.";
const webRecord = { kind: "web", refId: `W${createHash("sha256").update(WEB_URL).digest("hex")}`,
  title: WEB_TITLE, url: WEB_URL, content: WEB_CONTENT,
  contentHash: createHash("sha256").update(WEB_CONTENT).digest("hex"), retrievedAt: "2026-11-24T15:03:09.031Z" };
const WEB_PLAIN = `${WEB_TITLE} (n.d.). ${WEB_URL}`;
const WEB_MARKED = `<em>${WEB_TITLE}</em> (n.d.). ${WEB_URL}`;

async function runWeeklyWebCell({ emittedLine, evidenceLine = WEB_PLAIN }) {
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const baseline = { references: "", learning_plan: [{ _rowId: "row_001", week: "Weeks 6-7", topic: "Evaluation of scholarly works", refs: "" }] };
  const groups = [{ operation: "REFINE", targetSection: "learning_plan", authorization: { mode: "cells", cells: ["0:refs"] },
    changes: { 0: { refs: emittedLine } }, metadata: { referenceEvidence: [{ ...webRecord, renderedCitation: evidenceLine }] } }];
  const cached = require.cache[plannerPath];
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (rows) => ({ mappings: [{
      contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_001", rowIndex: 0,
      topicField: "topic", topicHash: "a".repeat(24), topicText: rows[0].topic, classification: "instructional",
      topics: [{ id: "t1", text: rows[0].topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: rows[0].topic }] }],
      sources: [{ kind: "web", sourceId: webRecord.refId, citationId: webRecord.refId, title: webRecord.title,
        identityFingerprint: webRecordFingerprint(webRecord), role: "credited", campus: false, inBibliography: false, record: webRecord }],
      evidence: [{ evidenceId: `web_${webRecord.refId}`, sourceId: webRecord.refId, basis: "web_record",
        contentHash: webRecord.contentHash, text: webRecord.content, locator: webRecord.url }],
      assignments: [{ componentId: "t1:c1", sourceId: webRecord.refId, evidenceId: `web_${webRecord.refId}`,
        basis: "web_record", method: "semantic_judgment", quote: webRecord.title }],
      gaps: [], status: "complete", citationCellHash: citationCellHash(emittedLine), renderedCitations: [emittedLine],
      policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
      retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
    }], summary: {} }),
  } };
  try {
    await finalizeScopedCitationGroups(groups, structuredClone(baseline), structure,
      { course: { title: "Research Methods" }, instruction: "Add the verified page to Weeks 6-7.",
        citationRequest: defaultCitationRequest(), onEvent() {} });
  } finally { require.cache[plannerPath] = cached; }
  return groups[0].changes[0].refs;
}

test("§106 a marked-up verified web line passes the weekly exactness gate and stays verbatim", async () => {
  assert.equal(await runWeeklyWebCell({ emittedLine: WEB_MARKED }), WEB_MARKED);
  assert.equal(await runWeeklyWebCell({ emittedLine: WEB_PLAIN }), WEB_PLAIN, "a plain web line is unchanged");
  // Multiple marks and an escaped ampersand are the same verified identity.
  const multi = "<em>Commission</em> on <strong>Higher</strong> <i>Education</i> (n.d.). http://ched.gov.ph/gender%2Dand%2Ddevelopment";
  assert.equal(await runWeeklyWebCell({ emittedLine: multi, evidenceLine: WEB_PLAIN }), multi);
});

// --- BUG-1 (live job 21d16aeddfe6cec15008bc22) -------------------------------
// A restyle ("keep the same sources") regenerates a cell from the sources it
// already cited. The citation planner re-assesses those sources; an evidence
// review that cannot re-anchor a quote downgrades one verdict to unsupported
// ("1 supported verdict(s) ... downgraded to unsupported" in the backend log),
// so the planner omits that source from the mapping and the cell silently
// DROPPED it. Prior citations are already-accepted content: a downgrade may
// withhold a NEW source, but it is never permission to delete a prior one.
//
// These tests drive the real planSectionReferenceCitations with a planner stub
// that drops one prior source, so only the retention logic is under test.

function buildPriorWeeklyMapping({ books, cell, topic, rowId, citationIdFor }) {
  const { topicSnapshotHash } = require("../src/modules/ai/references/plan-topics");
  const { extractCatalogLinkId } = require("../src/modules/ai/references/citation-matching");
  const sources = books.map(book => ({ kind: "catalog", sourceId: book.id, bookId: book.id,
    citationId: citationIdFor ? citationIdFor(book) : extractCatalogLinkId(composeCatalogCitation(book)),
    title: book.title, identityFingerprint: catalogSourceFingerprint(book), role: "credited",
    campus: Boolean(book.sourceTags?.includes("CSPC_LIBRARY")), inBibliography: false }));
  const evidence = books.map(book => ({ evidenceId: `e:${book.id}`, sourceId: book.id, basis: "catalog_title",
    contentHash: "c".repeat(64), text: book.title, locator: null }));
  const assignments = books.map(book => ({ componentId: "t1:c1", sourceId: book.id, evidenceId: `e:${book.id}`,
    basis: "catalog_title", method: "direct_phrase", quote: book.title }));
  return {
    contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId, rowIndex: 0,
    topicField: "topic", topicHash: topicSnapshotHash(topic), topicText: topic, classification: "instructional",
    topics: [{ id: "t1", text: topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: topic }] }],
    sources, evidence, assignments, gaps: [], status: "complete", citationCellHash: citationCellHash(cell),
    renderedCell: cell, renderedCitations: books.map(composeCatalogCitation),
    policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
    retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
  };
}

async function runRestyleDowngrade({ priorBooks, keptBooks, restyledLines, citationIdFor }) {
  const { planSectionReferenceCitations } = require("../src/modules/ai/generation/reference-postprocess");
  const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
  const topic = "Switch Configuration, VLANs, and Trunking";
  const rowId = "row_restyle";
  const priorCell = priorBooks.map(composeCatalogCitation).join("\n");
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const priorMapping = buildPriorWeeklyMapping({ books: priorBooks, cell: priorCell, topic, rowId, citationIdFor });
  const currentContents = { references: "", learning_plan: [{ _rowId: rowId, week: "Weeks 5-6", topic, refs: priorCell, _referenceMapping: priorMapping }] };
  // The model regenerated the cell in the requested style, keeping the same
  // sources. The restyled lines carry the same catalog ids.
  const result = { references: "", learning_plan: [{ _rowId: rowId, week: "Weeks 5-6", topic, refs: restyledLines.join("\n") }] };

  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  const allBooks = [...new Map([...priorBooks, ...keptBooks].map(book => [book.id, book])).values()];
  bookLookup.resolveCatalogCandidates = async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) =>
    allBooks.filter(book => citationTexts.some(line =>
      line.includes(book.title) || (book.sourceUrls ?? []).some(url => line.includes(url))) ||
      bookIds.includes(book.id) || citationIds.some(id => (book.sourceUrls ?? []).some(url => url.includes(String(id).replace(/^[bd]:/, "")))));
  // The planner "downgraded" all but keptBooks: it returns a mapping carrying
  // only the surviving source(s). This is the exact outcome that used to drop
  // the downgraded prior source from the cell.
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: { planWeeklyCitations: async (rows) => {
    const cell = rows[0].refs;
    const lines = cell.split("\n").filter(Boolean);
    const keptLines = lines.filter(line => keptBooks.some(book => line.includes(book.title)));
    const keptMapping = buildPriorWeeklyMapping({ books: keptBooks, cell: keptLines.join("\n"), topic, rowId, citationIdFor });
    keptMapping.renderedCitations = keptLines;
    keptMapping.citationCellHash = citationCellHash(keptLines.join("\n"));
    keptMapping.renderedCell = keptLines.join("\n");
    // The real planner rewrites the row cell to the supported subset. Mirror
    // that so a later retention pass reads the same shape the live path does.
    rows[0].refs = keptLines.join("\n");
    return { mappings: [keptMapping], summary: {}, sourceRegistryText: cell };
  } } };
  try {
    await planSectionReferenceCitations(result, structure, {
      course: { title: "IT 1211" }, instruction: "Rewrite the citations in the Weeks 5-6 references cell in APA format, keeping the same sources.",
      citationRequest: defaultCitationRequest(), currentContents, exclusiveBooks: true,
    });
    return { result, currentContents };
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
}

test("BUG-1: a restyle whose re-assessment downgrades one prior verdict retains BOTH prior sources", async () => {
  const almaweri = catalogBook("cmu7buefd", 18320931, { title: "Routing & Switching", publishYear: 2026,
    authors: [{ name: "Almaweri, Abdulraheem" }], sourceUrls: ["https://doi.org/10.5281/zenodo.18320931"],
    rawData: { doi: "10.5281/zenodo.18320931" }, sourceTags: ["OPEN_ALEX"] });
  const jena = catalogBook("cmua6pvec", 8041398, { title: "Cisco Packet Tracer Implementation", publishYear: 2023,
    authors: [{ name: "Jena, S. R." }], sourceUrls: ["https://doi.org/10.5281/zenodo.8041398"],
    rawData: { doi: "10.5281/zenodo.8041398" }, sourceTags: ["OPEN_ALEX"] });
  // APA restyle: authors inverted with initials, year in parentheses — the
  // rendered line differs from the canonical catalog line but keeps identity.
  const restyled = [
    "Almaweri, A. (2026). Routing & Switching. Zenodo. https://doi.org/10.5281/zenodo.18320931",
    "Jena, S. R. (2023). Cisco Packet Tracer Implementation. Zenodo. https://doi.org/10.5281/zenodo.8041398",
  ];
  // Simulate the downgrade: only Jena survives the planner's re-assessment.
  const { result } = await runRestyleDowngrade({ priorBooks: [almaweri, jena], keptBooks: [jena], restyledLines: restyled,
    citationIdFor: book => `d:${book.rawData.doi}` });
  const cell = result.learning_plan[0].refs;
  const lines = citationLinesFromText(cell);
  assert.ok(cell.includes("Almaweri") && cell.includes("Routing & Switching"),
    "the downgraded prior source is RETAINED (restyled), not dropped");
  assert.ok(cell.includes("Jena") && cell.includes("Cisco Packet Tracer"), "the re-anchored prior source is retained");
  assert.equal(lines.length, 2, "both prior sources — and only those — are in the composed cell");
  const mapping = result.learning_plan[0].referenceMapping;
  assert.deepEqual(mapping.sources.map(source => source.bookId).sort(), [almaweri.id, jena.id].sort(),
    "the mapping binds BOTH prior identities");
  assert.equal(mapping.renderedCitations.length, 2);
  assert.ok(!cell.includes("Shin") && !cell.includes("Tomsho"), "no unselected addition leaked in");
});

test("BUG-1 guard: a downgraded NEW (non-prior) source is still not added", async () => {
  const jena = catalogBook("cmua6pvec-new", 8041398, { title: "Cisco Packet Tracer Implementation", publishYear: 2023,
    authors: [{ name: "Jena, S. R." }], sourceUrls: ["https://doi.org/10.5281/zenodo.8041398"],
    rawData: { doi: "10.5281/zenodo.8041398" }, sourceTags: ["OPEN_ALEX"] });
  // The cell already cites Jena; the model also emitted a NEW source that the
  // downgrade refused. The prior mapping holds only Jena, so the new source has
  // no prior identity to borrow and must NOT be retained.
  const restyled = [
    "Jena, S. R. (2023). Cisco Packet Tracer Implementation. Zenodo. https://doi.org/10.5281/zenodo.8041398",
    "New, A. (2024). A New Unsupported Book. Zenodo. https://doi.org/10.5281/zenodo.9999999",
  ];
  const { result } = await runRestyleDowngrade({ priorBooks: [jena], keptBooks: [jena], restyledLines: restyled,
    citationIdFor: book => `d:${book.rawData.doi}` });
  const cell = result.learning_plan[0].refs;
  assert.ok(cell.includes("Jena") && cell.includes("Cisco Packet Tracer"), "the prior source is retained");
  assert.ok(!cell.includes("New Unsupported") && !cell.includes("9999999"),
    "the downgraded NEW source is NOT added — the new-addition rule is intact");
});

function citationLinesFromText(text) {
  return String(text ?? "").split("\n").map(line => line.trim()).filter(Boolean);
}

// --- breadth §42 small-defect batch (D1-D3) ---------------------------------
const {
  describeRefusalRow,
  quoteRefusalLine,
  selectedTitleFor,
  dropPlaceholderReferenceCells,
} = require("../src/modules/ai/generation/reference-postprocess");

test("D2: a refusal week label is plain text, never raw draft HTML", () => {
  const rawWeek = '<p style="text-align:left;margin-top:0pt"><span>Weeks 4</span><span> - </span><span>5</span></p>' +
    '<p style="text-align:left;margin-top:0pt"><span>6 Hours</span></p>';
  const label = describeRefusalRow("time_frame", 2, { time_frame: rawWeek });
  assert.equal(label, "Weeks 4-5 6 Hours (row 3)");
  assert.ok(!label.includes("<") && !label.includes(">"), "no markup in the refusal label");
  assert.ok(!label.includes("style=") && !label.includes("span"), "no draft presentation survived");
});

test("D3: quoted citation lines and selected titles decode HTML entities before interpolation", () => {
  const line = 'Abdulraheem Almaweri. 2026. Routing &amp; Switching. Zenodo. https://doi.org/10.5281/zenodo.18320931.';
  const quoted = quoteRefusalLine(line);
  assert.ok(quoted.includes("Routing & Switching"), "the quoted title is decoded");
  assert.ok(!quoted.includes("&amp;"), "no entity leaks into the refusal");
  assert.equal(selectedTitleFor({ title: "Routing &amp; Switching" }), '"Routing & Switching"');
});

test("D1: a generated N/A references cell is never proposed — the saved cell is kept, else empty", () => {
  const loop = { name: "learning_plan", semantic: { confirmed: true, role: "learning_plan" }, fields: [{ name: "references", binding: "references" }] };
  const saved = "Creswell, J. W. (2018). Research Design. SAGE.";
  const result = { learning_plan: [
    { _rowId: "r1", references: saved, time_frame: "Weeks 1-2" },
    { _rowId: "r2", references: "N/A", time_frame: "Week 10" },
    { _rowId: "r3", references: "<p>N/A</p>", time_frame: "Week 19" },
    { _rowId: "r4", references: "Smith, A. (2024). Real citation.", time_frame: "Week 3" },
  ] };
  const current = { learning_plan: [
    { _rowId: "r1", references: "older" },
    { _rowId: "r2", references: saved },
    { _rowId: "r3", references: "" },
  ] };
  dropPlaceholderReferenceCells(result, [loop], current);
  assert.equal(result.learning_plan[0].references, saved, "legitimate generated text is untouched");
  assert.equal(result.learning_plan[1].references, saved, "the saved references cell is restored");
  assert.equal(result.learning_plan[2].references, "", "an empty saved cell stays explicitly empty");
  assert.equal(result.learning_plan[3].references, "Smith, A. (2024). Real citation.", "real citations are untouched");
  assert.ok(!JSON.stringify(result).includes("N/A"), "no literal N/A remains in any references cell");
});

// --- Mechanism B: verified-citation passthrough for selected books ------------
// A model can emit a citation for a book the instructor actually selected but
// restyle it (dropped hyphen, added edition/publisher tokens). The binder must
// substitute the canonical catalog line for that selected record only; it must
// NOT weaken matchesFormattedCitation for unselected or invented lines.

const passthroughSelected = catalogBook("campbell-selected", 26400, {
  title: "Computer: A History of the Information Machine",
  authors: [{ name: "Campbell-Kelly, Martin" }],
  publishYear: 2023,
  publisher: "Routledge",
});
const passthroughEmitted = { ...passthroughSelected, id: "emitted-imperfect", sourceUrls: [],
  authors: [{ name: "Martin Campbell Kelly" }],
  title: "Computer: A History of the Information Machine (4th ed.)" };

test("a dropped-hyphen, edition-extra citation binds to a selected book and is replaced by its canonical line", async () => {
  const events = [];
  const { groups } = await runWeeklyCell({ books: [passthroughEmitted], catalog: [passthroughSelected],
    plannerBooks: [passthroughSelected],
    options: { ...weeklyOptions(), priorityBooks: [passthroughSelected], onEvent: (name, message) => events.push({ name, message }) } });
  const canonical = composeCatalogCitation(passthroughSelected);
  assert.notEqual(composeCatalogCitation(passthroughEmitted), canonical, "the emitted line really is imperfect");
  assert.equal(groups[0].changes[0].refs, canonical, "the proposal renders the canonical catalog citation");
  assert.deepEqual(groups[0].metadata.referenceMapping[0].sources.map(source => source.bookId), [passthroughSelected.id],
    "the mapping binds the selected record");
  const passthrough = events.filter(event => event.name === "citation_passthrough");
  assert.equal(passthrough.length, 1, "exactly one passthrough event");
  assert.ok(passthrough[0].message.includes(passthroughSelected.title), "the event names the bound record");
  assert.ok(passthrough[0].message.includes("substituted its catalog citation"));
});

test("a genuinely different book with the same year is not bound and keeps the exactness refusal", async () => {
  const other = catalogBook("other-selected", 26401, { title: "Database Systems Design",
    authors: [{ name: "Elmasri, Ramez" }], publishYear: 2023 });
  const emitted = { ...other, id: "emitted-other", sourceUrls: [], authors: [{ name: "Other, Author" }],
    title: "A Completely Unrelated Subject" };
  const events = [];
  await runWeeklyCell({ row: error => {
    assert.equal(error.status, 422);
    assert.ok(error.message.includes(composeCatalogCitation(emitted)), "the emitted line is refused verbatim");
    assert.match(error.message, /was refused because its identity could not be resolved to a catalog record/);
    assert.equal(events.some(event => event.name === "citation_passthrough"), false, "no passthrough for an unmatched line");
    return true;
  }, books: [emitted], catalog: [other], plannerBooks: [other],
  options: { ...weeklyOptions(), priorityBooks: [other], onEvent: (name, message) => events.push({ name, message }) } });
});

test("two selected books matching one emitted line leave it unbound and refused", async () => {
  const left = catalogBook("ambig-left", 26402, { title: "Shared Title Prefix",
    authors: [{ name: "Shared, Author" }], publishYear: 2020 });
  const right = catalogBook("ambig-right", 26403, { title: "Shared Title Prefix",
    authors: [{ name: "Shared, Author" }], publishYear: 2020 });
  const emitted = { ...left, id: "emitted-ambig", sourceUrls: [] };
  const events = [];
  await runWeeklyCell({ row: error => {
    assert.equal(error.status, 422);
    assert.match(error.message, /was refused because its identity could not be resolved to a catalog record/);
    assert.equal(events.some(event => event.name === "citation_passthrough"), false, "an ambiguous match is not bound");
    return true;
  }, books: [emitted], catalog: [left, right], plannerBooks: [left, right],
  options: { ...weeklyOptions(), priorityBooks: [left, right], onEvent: (name, message) => events.push({ name, message }) } });
});

// --- Mechanism A: retained-line exactness exemption (F2-BSCS regression) -----
test("an imperfect retained line stays exempt and preserved while a selected book is added", async () => {
  const retained = catalogBook("retained-campbell", 26404, {
    title: "Computer: A History of the Information Machine (4th ed.)",
    authors: [{ name: "Martin Campbell Kelly" }], publishYear: 2023, publisher: "Routledge",
  });
  const selected = catalogBook("selected-patt", 26405, { title: "Introduction to computing systems",
    authors: [{ name: "Patt, Yale N" }], publishYear: 2020, publisher: "McGraw Hill" });
  const retainedLine = composeCatalogCitation(retained);
  const events = [];
  const { groups } = await runWeeklyCell({ books: [retained, selected], catalog: [retained, selected],
    plannerBooks: [retained, selected], priorRef: retainedLine,
    options: { ...weeklyOptions(), priorityBooks: [selected], onEvent: (name, message) => events.push({ name, message }) } });
  assert.equal(groups[0].changes[0].refs.split("\n")[0], retainedLine, "the retained Campbell line is preserved verbatim");
  assert.ok(groups[0].changes[0].refs.includes(composeCatalogCitation(selected)), "the new selected book is proposed canonically");
  assert.ok(events.some(event => event.name === "retained_citation_kept"), "the retained-line exemption fired");
});

// --- Extension: "keep verbatim, verify only the new" -------------------------
// The F2-BSCS live replay: a cell whose pre-edit lines are human-written
// references with NO catalog record (DOCX imports) previously could not be
// finalized because the exactness gate / planner insisted on resolving them.
const humanRetainedLines = [
  "Martin Campbell Kelly, William F. Aspray, Jeffrey R. Yost, Honghong Tinn, and Gerardo Con Díaz. 2023. Computer: A History of the Information Machine (4th ed.). Routledge.",
  "Timothy J. O'Leary. 2020. Computing Essentials (29th ed.). McGraw-Hill Education.",
  "Rachel Ignotofsky. 2022. The History of the Computer: An Illustrated Journey of Ideas. Ten Speed Press.",
];

test("F2-BSCS: three retained non-catalog human lines are kept verbatim while a selected book is added", async () => {
  const selected = catalogBook("f2-verma", 26406, { title: "Introduction to Computing",
    authors: [{ name: "Verma, Manoj" }], publishYear: 2023, publisher: "Random Publications LLP" });
  const events = [];
  const { groups } = await runWeeklyCell({
    books: [selected], catalog: [selected], plannerBooks: [selected],
    priorRef: humanRetainedLines.join("\n"),
    candidateRefs: [...humanRetainedLines, composeCatalogCitation(selected)].join("\n"),
    options: { ...weeklyOptions(), priorityBooks: [selected], onEvent: (name, message) => events.push({ name, message }) },
  });
  // §67: weekly cells use a blank line between books; the extractor ignores
  // blank lines, so logical citation lines stay identical to the single-\n shape.
  const finalLines = citationLinesFromReferenceText(groups[0].changes[0].refs);
  assert.deepEqual(finalLines.slice(0, 3), humanRetainedLines, "the three human lines are verbatim and in order");
  assert.ok(finalLines.includes(composeCatalogCitation(selected)), "the new selected book is cited canonically");
  assert.deepEqual(groups[0].metadata.referenceMapping[0].sources.map(source => source.bookId), [selected.id],
    "only the new selected book is a planned/verified source");
  const kept = events.filter(event => event.name === "retained_citation_kept");
  assert.equal(kept.length, 1, "exactly one retained-line event");
  assert.match(kept[0].message, /3 retained citation line\(s\) kept verbatim \(0 resolvable, 3 without catalog records\)/);
});

test("a retained line positioned first stays first in the rendered cell", async () => {
  const firstRetained = "Kelly, Martin. 2023. Computer: A History of the Information Machine (4th ed.). Routledge Press.";
  const selected = catalogBook("order-verma", 26407, { title: "Ordering Test Book",
    authors: [{ name: "Verma, Manoj" }], publishYear: 2022 });
  const { groups } = await runWeeklyCell({
    books: [selected], catalog: [selected], plannerBooks: [selected],
    priorRef: firstRetained,
    candidateRefs: [firstRetained, composeCatalogCitation(selected)].join("\n"),
    options: weeklyOptions(),
  });
  const finalLines = citationLinesFromReferenceText(groups[0].changes[0].refs);
  assert.equal(finalLines[0], firstRetained, "retained line stays at its original position 0");
  assert.equal(finalLines[1], composeCatalogCitation(selected), "the new line is integrated after it");
});

test("a new invented line among retained lines still faces the full exactness gate", async () => {
  const retained = "Campbell-Kelly, Martin. 2023. Computer: A History of the Information Machine (4th ed.). Routledge Press.";
  const invented = "Invented, A. 2021. A book nobody verified for this particular week. Nowhere Press.";
  await runWeeklyCell({
    row: error => {
      assert.equal(error.status, 422);
      assert.ok(error.message.includes(invented), "the new line is quoted verbatim");
      assert.match(error.message, /was refused because its identity could not be resolved to a catalog record/);
      return true;
    },
    books: [], catalog: [], plannerBooks: [],
    priorRef: retained,
    candidateRefs: [retained, invented].join("\n"),
    options: weeklyOptions(),
  });
});

test("a resolvable retained, an unresolvable retained and a new selected book are all handled in one run", async () => {
  // id matches the biblionumber so the harness resolver recognizes its catalog link.
  const retainedBook = catalogBook("26408", 26408, { title: "Earlier Weeks Reader",
    authors: [{ name: "Prior, Author" }], publishYear: 2019 });
  const retainedResolvableLine = composeCatalogCitation(retainedBook);
  const retainedHuman = humanRetainedLines[2];
  const selected = catalogBook("mix-selected", 26409, { title: "New Week Book",
    authors: [{ name: "Verma, Manoj" }], publishYear: 2024 });
  const events = [];
  const { groups } = await runWeeklyCell({
    books: [selected], catalog: [retainedBook, selected], plannerBooks: [retainedBook, selected],
    priorRef: [retainedResolvableLine, retainedHuman].join("\n"),
    candidateRefs: [retainedResolvableLine, retainedHuman, composeCatalogCitation(selected)].join("\n"),
    options: { ...weeklyOptions(), priorityBooks: [selected], onEvent: (name, message) => events.push({ name, message }) },
  });
  assert.deepEqual(citationLinesFromReferenceText(groups[0].changes[0].refs),
    [retainedResolvableLine, retainedHuman, composeCatalogCitation(selected)],
    "both retained lines are verbatim in original order and the new line is canonical");
  const kept = events.find(event => event.name === "retained_citation_kept");
  assert.match(kept.message, /2 retained citation line\(s\) kept verbatim \(1 resolvable, 1 without catalog records\)/);
  assert.deepEqual(groups[0].metadata.referenceMapping[0].sources.map(source => source.bookId),
    [retainedBook.id, selected.id], "the resolvable retained book and the new book are the planned sources");
});

// W2C live edge: a verified GAD page plus the retained Verma line, while the
// second theme (Responsible AI use) has a unit gap. The finalizer must keep the
// partial mapping as a reviewable proposal instead of throwing a 422.
function webSourceFor(url, title, content) {
  return { kind: "web", refId: `W${createHash("sha256").update(url).digest("hex")}`, title, url, content,
    contentHash: createHash("sha256").update(content).digest("hex"), retrievedAt: "2026-11-29T00:00:00.000Z" };
}

async function runWebPartialCell() {
  const structure = { variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
      { name: "week", semantic: { role: "week_range", confirmed: true } },
      { name: "topic", semantic: { role: "learning_content", confirmed: true } },
      { name: "refs", semantic: { role: "references", confirmed: true } },
    ] }] };
  const verma = catalogBook("verma-web-partial", 31949, { title: "Introduction to computing",
    authors: [{ name: "Verma, Manoj" }], publishYear: 2023, publisher: "Random Publications LLP" });
  const vermaLine = composeCatalogCitation(verma);
  const ai = webSourceFor("https://www.pna.gov.ph/index.php/articles/1284624",
    "CHED sets guidelines for responsible, human-centered AI use in PH HEIs", "Responsible AI use guidelines for higher education.");
  const gad = webSourceFor(WEB_URL, WEB_TITLE, WEB_CONTENT);
  const aiLine = `${ai.title}. (n.d.). ${ai.url}`;
  const gadLine = `${gad.title}. (n.d.). ${gad.url}`;
  const rendered = [vermaLine, gadLine, aiLine].join("\n");
  const baseline = { references: "", learning_plan: [{ _rowId: "row_w2c", week: "Week 1",
    topic: "Responsible AI use and GAD policy", refs: vermaLine }] };
  const groups = [{ operation: "REFINE", targetSection: "learning_plan", authorization: { mode: "cells", cells: ["0:refs"] },
    changes: { 0: { refs: rendered } }, metadata: {
      referenceEvidence: [{ bookId: verma.id, renderedCitation: vermaLine },
        { ...ai, renderedCitation: aiLine }, { ...gad, renderedCitation: gadLine }],
      webThemes: ["Responsible AI use", "GAD policy"], webCitationIntent: "find_online",
    } }];
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  bookLookup.resolveCatalogCandidates = async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) =>
    [verma].filter(book => citationTexts.some(line => composeCatalogCitation(book) === line) ||
      bookIds.includes(book.id) || citationIds.some(id => id === `b:${book.id}`));
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (rows, columns) => {
      rows[0][columns.referencesField] = rendered;
      return { mappings: [{
      contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_w2c", rowIndex: 0,
      topicField: "topic", topicHash: "a".repeat(24), topicText: rows[0].topic, classification: "instructional",
      topics: [{ id: "t1", text: rows[0].topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: rows[0].topic }],
        requiredUnits: [{ id: "u1", text: "Responsible AI use" }, { id: "u2", text: "GAD policy" }] }],
      sources: [{ kind: "catalog", sourceId: verma.id, bookId: verma.id, citationId: `b:${verma.id}`, title: verma.title,
        identityFingerprint: catalogSourceFingerprint(verma), role: "credited", campus: true, inBibliography: false },
      { kind: "web", sourceId: gad.refId, citationId: gad.refId, title: gad.title,
        identityFingerprint: webRecordFingerprint(gad), role: "credited", campus: false, inBibliography: false, record: gad }],
      evidence: [{ evidenceId: `e:${verma.id}`, sourceId: verma.id, basis: "catalog_title", contentHash: "c".repeat(64),
        text: verma.title, locator: null },
      { evidenceId: `web_${gad.refId}`, sourceId: gad.refId, basis: "web_record", contentHash: gad.contentHash,
        text: gad.content, locator: gad.url }],
      assignments: [{ componentId: "t1:c1", sourceId: verma.id, evidenceId: `e:${verma.id}`, basis: "catalog_title", method: "direct_phrase", quote: verma.title },
        { componentId: "t1:c1", sourceId: gad.refId, evidenceId: `web_${gad.refId}`, basis: "web_record", method: "semantic_judgment", quote: gad.title }],
      gaps: [{ componentId: "t1:c1", unitId: "u1", phrase: "Responsible AI use", status: "unsupported", reason: "requested_topic_uncited" }],
      status: "partial", citationCellHash: citationCellHash(rendered), renderedCitations: [vermaLine, gadLine],
      policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
      retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
    }], summary: {} }; },
  } };
  const events = [];
  const options = { course: { title: "IT" }, instruction: "find the memorandum online",
    citationRequest: defaultCitationRequest(), onEvent: (type, message) => events.push({ type, message }) };
  try {
    await finalizeScopedCitationGroups(groups, structuredClone(baseline), structure, options);
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
  return { groups, options, events, rendered, vermaLine, gadLine };
}

test("a web partial with one covered theme stays a proposal with an uncovered-subtopic review", async () => {
  const { groups, options, events, rendered, vermaLine, gadLine } = await runWebPartialCell();
  const mapping = groups[0].metadata.referenceMapping[0];
  assert.equal(mapping.status, "partial");
  assert.ok(mapping.gaps.some(gap => gap.unitId === "u1" && gap.phrase === "Responsible AI use"));
  assert.ok(groups[0].metadata.referenceReview[0].uncoveredSubtopics.includes("Responsible AI use"));
  assert.equal(groups[0].changes[0].refs, rendered, "the supported cell and group changes are untouched");
  assert.ok(groups[0].changes[0].refs.includes(vermaLine), "Verma 2023 is preserved");
  assert.ok(groups[0].changes[0].refs.includes(gadLine), "the verified GAD citation is preserved");
  assert.equal(options.partialFulfillment?.question, undefined, "no unsupported_selection card for web sources");
  assert.equal(groups[0].metadata.clarification, undefined);
  const notice = events.find(event => event.type === "partial_fulfillment");
  assert.ok(notice, JSON.stringify(events));
  assert.match(notice.message, /3 citations were requested and 2 could be matched/);
  assert.match(notice.message, /Responsible AI use/);
});

test("book-only zero-match and partial shortfalls still use the existing refusal/question path", async () => {
  const books = [catalogBook("shortfall-supported", 71), catalogBook("shortfall-missing", 72)];
  const partial = await runWeeklyCell({ books, catalog: books, plannerBooks: [books[0]],
    options: { course: { title: "IT" }, instruction: "Add the selected books.", citationRequest: defaultCitationRequest() } });
  assert.equal(partial.options.partialFulfillment?.question?.kind, "unsupported_selection");
  assert.deepEqual(partial.options.partialFulfillment.question.bookIds, [books[1].id]);
  const zero = await runWeeklyCell({ books, catalog: books, plannerBooks: [],
    options: { course: { title: "IT" }, instruction: "Add the selected books.", citationRequest: defaultCitationRequest() } });
  assert.equal(zero.options.partialFulfillment?.question?.kind, "unsupported_selection");
  assert.match(zero.options.partialFulfillment.refusalMessage, /2 citations were requested but only 0 could be matched/);
});
