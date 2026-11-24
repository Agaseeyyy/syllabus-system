"use strict";

// §102 follow-up (GLM H1/M2/M4/M5) — offline, deterministic fixtures only.
// H1: a scoped no-selection week add whose widened pool over-delivers must
// propose exactly the requested count and carry a non-blocking note.
// M2: an empty-instruction segment regeneration must derive the same empty-row
// week scope as the full path. M4/M5: evidence trims respect word/URL bounds.

const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const tls = require("node:tls");

const violations = [];
net.Socket.prototype.connect = function () { violations.push("net.Socket.connect"); throw new Error("network blocked in offline fixtures"); };
tls.connect = function () { violations.push("tls.connect"); throw new Error("network blocked in offline fixtures"); };
global.fetch = function () { violations.push("fetch"); return Promise.reject(new Error("network blocked in offline fixtures")); };
test.after(() => { assert.deepEqual(violations, [], `offline fixtures reached a real boundary: ${violations.join(", ")}`); });

const { finalizeScopedCitationGroups, planSectionReferenceCitations } = require("../src/modules/ai/generation/reference-postprocess");
const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
const { catalogCitationId } = require("../src/modules/ai/references/citation-registry");
const { citationCellHash, validateRowMapping, catalogSourceFingerprint } = require("../src/modules/ai/references/topic-citation-bindings");
const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { EVIDENCE_BOUNDS, citationLine, selectBestTocLine, selectDescriptionWindow } = require("../src/modules/ai/references/evidence-bundle");
const bookLookup = require("../src/modules/book-lookup");

const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");
const base = { publisher: "SAGE", publishYear: 2023, authors: [{ name: "Dane, Francis C." }], sourceTags: ["CSPC_LIBRARY"] };
const catalogBook = (id, biblionumber, overrides = {}) => ({ ...base, id, title: `Research source ${biblionumber}`,
  sourceUrls: [`https://library.example.org/cgi-bin/koha/opac-detail.pl?biblionumber=${biblionumber}`], ...overrides });
const STRUCTURE = () => ({ variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
  loops: [{ name: "learning_plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "week", semantic: { role: "week_range", confirmed: true } },
    { name: "topic", semantic: { role: "learning_content", confirmed: true } },
    { name: "refs", semantic: { role: "references", confirmed: true } },
    { name: "care", semantic: { role: "care_week_flag", confirmed: true } },
  ] }] });
const BASELINE = () => ({ references: "", learning_plan: [{ _rowId: "row_001", week: "Weeks 6-7", topic: "Needs assessment and scholarly appraisal", refs: "" }] });

// Stub only the catalog resolver and the planner. The finalizer's whole count,
// mapping-rebuild, payload and validation chain is the real code.
async function runScoped({ requested, verified, mode = "cells", instruction = "Add a citation to Weeks 6-7 of the learning plan." }) {
  const structure = STRUCTURE();
  const baseline = BASELINE();
  const rendered = requested.map(composeCatalogCitation);
  const groups = mode === "cells"
    ? [{ operation: "REFINE", targetSection: "learning_plan", authorization: { mode: "cells", cells: ["0:refs"] },
      changes: { 0: { refs: rendered.join("\n") } } }]
    : (() => {
      const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
      const document = buildOperationDocument({ contents: baseline, structure, keys: ["learning_plan"] });
      const target = [...document.targets.values()].find(entry => entry.kind === "cell" && entry.field === "refs");
      const location = { id: "op1", before: { rowId: "row_001", field: "refs", path: [] }, after: { rowId: "row_001", field: "refs", path: [] } };
      return [{ operation: "REFINE", targetSection: "learning_plan",
        authorization: { mode: "document_operations", targetSection: "learning_plan", definition: structure.loops[0],
          operations: [{ id: "op1", kind: "insert_text", targetId: target.id, selectionIds: [], anchorId: null, position: "end",
            findText: null, mark: null, listType: null, count: 1, instruction: "Add the citation", dependsOn: [] }] },
        changes: { values: [{ operationId: "op1", value: { text: rendered.join("\n"), marks: [] } }] },
        metadata: { operations: [{ id: "op1", kind: "insert_text", targetId: target.id, instruction: "Add the citation", dependsOn: [], location }] } }];
    })();
  const events = [];
  const options = { course: { title: "Research Methods" }, instruction, citationRequest: defaultCitationRequest(),
    onEvent: (type, message) => events.push({ type, message }) };
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  const catalog = [...new Set([...requested, ...verified])];
  bookLookup.resolveCatalogCandidates = async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) =>
    catalog.filter(book => citationTexts.some(line => composeCatalogCitation(book) === line) ||
      bookIds.includes(book.id) || citationIds.includes(catalogCitationId(book)));
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (rows) => {
      const verifiedInRankOrder = verified;
      const plannedRendered = verifiedInRankOrder.map(composeCatalogCitation);
      return {
        mappings: [{ contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: "row_001", rowIndex: 0,
          topicField: "topic", topicHash: "a".repeat(24), topicText: rows[0].topic, classification: "instructional",
          topics: [{ id: "t1", text: rows[0].topic, hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: rows[0].topic }] }],
          sources: verifiedInRankOrder.map(book => ({ kind: "catalog", sourceId: book.id, bookId: book.id,
            citationId: catalogCitationId(book), title: book.title, identityFingerprint: catalogSourceFingerprint(book),
            role: "credited", campus: book.sourceTags.includes("CSPC_LIBRARY"), inBibliography: false })),
          evidence: verifiedInRankOrder.map(book => ({ evidenceId: `e:${book.id}`, sourceId: book.id, basis: "catalog_title",
            contentHash: "c".repeat(64), text: book.title, locator: null })),
          assignments: verifiedInRankOrder.map(book => ({ componentId: "t1:c1", sourceId: book.id, evidenceId: `e:${book.id}`,
            basis: "catalog_title", method: "direct_phrase", quote: book.title })),
          gaps: [], status: "complete", citationCellHash: citationCellHash(plannedRendered.join("\n")),
          renderedCitations: plannedRendered, policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
          retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false } }], summary: {},
      };
    },
  } };
  try {
    await finalizeScopedCitationGroups(groups, structuredClone(baseline), structure, options);
    return { groups, options, events, baseline };
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
}

// ---------------------------------------------------------------------------
// FIX A — over-match resolution
// ---------------------------------------------------------------------------

const V0 = catalogBook("v0", 2000, { title: "Evaluating research (rank 0)" });
const V1 = catalogBook("v1", 2001, { title: "Needs assessment: the requested source" });
const V2 = catalogBook("v2", 2002, { title: "Case studies in needs assessment" });

test("H1: over-match proposes exactly the requested count from the verified pool and names the rest", async () => {
  // Verified rank order puts the requested source first; two extra records are
  // also verified by the widened pool.
  const verified = [V1, V0, V2];
  const { groups, events } = await runScoped({ requested: [V1], verified });
  const mapping = groups[0].metadata.referenceMapping[0];
  assert.equal(mapping.sources.length, 1, "cell is capped to the requested count");
  assert.equal(mapping.sources[0].bookId, V1.id, "deterministic pick: requested, top-ranked source");
  assert.equal(mapping.renderedCitations.length, 1);
  assert.equal(mapping.status, "complete", "covered week stays complete");
  assert.equal(validateRowMapping(mapping).ok, true, "capped mapping still satisfies the shared contract");

  const notice = groups[0].metadata.overMatchNotice;
  assert.ok(notice, "a non-blocking note is persisted on the proposal group");
  assert.equal(notice.kind, "verified_sources_not_requested");
  assert.equal(notice.requestedCount, 1);
  assert.equal(notice.verifiedCount, 3);
  assert.deepEqual(notice.proposedSourceIds, [V1.id]);
  assert.deepEqual(notice.additionalSources.map(source => source.bookId), [V0.id, V2.id], "extras in rank order");
  assert.ok(notice.additionalSources.every(source => source.title && source.citation));

  const event = events.find(entry => entry.type === "over_match_notice");
  assert.ok(event, "an audit event is emitted");
  assert.match(event.message, /2 additional verified sources/);
  assert.ok(event.message.includes(V0.title));
  assert.ok(event.message.includes(V2.title));
  assert.ok(!events.some(entry => entry.type === "evidence_gate"), "no refusal event on the success path");
});

test("H1: repeat runs pick the same source (stable, deterministic)", async () => {
  const verified = [V1, V0, V2];
  const first = await runScoped({ requested: [V1], verified });
  const second = await runScoped({ requested: [V1], verified });
  const pick = result => result.groups[0].metadata.referenceMapping[0].sources.map(source => source.bookId);
  assert.deepEqual(pick(first), pick(second));
  assert.deepEqual(first.groups[0].metadata.overMatchNotice.additionalSources,
    second.groups[0].metadata.overMatchNotice.additionalSources);
});

test("H1: the deterministic pick keeps requested sources even when they are not rank 1", async () => {
  // A discovered source outranks the model's own proposal. The requested
  // source is retained (so the applied cell never loses authored content) and
  // the higher-ranked discovery is named in the note instead.
  const verified = [V0, V1, V2];
  const { groups } = await runScoped({ requested: [V1], verified });
  const mapping = groups[0].metadata.referenceMapping[0];
  assert.deepEqual(mapping.sources.map(source => source.bookId), [V1.id]);
  assert.deepEqual(groups[0].metadata.overMatchNotice.additionalSources.map(source => source.bookId), [V0.id, V2.id]);
});

test("H1: document-operation payloads are trimmed to the same capped cell", async () => {
  const { groups } = await runScoped({ requested: [V1], verified: [V1, V0, V2], mode: "document_operations" });
  const mapping = groups[0].metadata.referenceMapping[0];
  const payload = groups[0].changes.values[0].value.text;
  assert.equal(payload.split("\n").filter(Boolean).length, 1, "only the requested citation is appended");
  assert.ok(payload.includes("2001"), "the payload keeps the deterministic pick");
  assert.ok(!payload.includes("2000") && !payload.includes("2002"), "extra verified lines are stripped");
  assert.equal(citationCellHash(payload), mapping.citationCellHash, "applied cell hash matches the capped mapping");
  assert.ok(groups[0].metadata.overMatchNotice);
  assert.match(groups[0].authorization.operations[0].instruction, /Append exactly these citations/);
});

test("H1: exact match is unchanged (no note, no event)", async () => {
  const { groups, events } = await runScoped({ requested: [V1], verified: [V1] });
  assert.equal(groups[0].metadata.referenceMapping[0].sources.length, 1);
  assert.equal(groups[0].metadata.overMatchNotice, undefined);
  assert.ok(!events.some(entry => entry.type === "over_match_notice"));
});

test("H1: under-match keeps the partial-fulfillment question (semantics unchanged)", async () => {
  const { groups, options, events } = await runScoped({ requested: [V1, V0], verified: [V1] });
  const question = options.partialFulfillment?.question ?? groups[0].metadata?.clarification;
  assert.ok(question, "under-match still raises the structured question");
  assert.equal(question.kind, "unsupported_selection");
  assert.equal(groups[0].metadata.overMatchNotice, undefined, "no over-match note on an under-match");
  assert.ok(!events.some(entry => entry.type === "over_match_notice"));
});

test("H1: zero-match keeps its honest clarification path (no over-match note)", async () => {
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cached = require.cache[plannerPath];
  bookLookup.resolveCatalogCandidates = async ({ citationIds = [] } = {}) =>
    [V1].filter(book => citationIds.includes(catalogCitationId(book)));
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async () => ({ mappings: [{ contractVersion: CITATION_MAPPING_VERSION,
      sourceMembership: "weekly", rowId: "row_001", rowIndex: 0, topicField: "topic", topicHash: "a".repeat(24),
      topicText: "Needs assessment", classification: "instructional",
      topics: [{ id: "t1", text: "Needs assessment", hash: "b".repeat(24), components: [{ id: "t1:c1", phrase: "Needs assessment" }] }],
      sources: [], evidence: [], assignments: [], gaps: [{ componentId: "t1:c1", phrase: "Needs assessment",
        status: "unsupported", reason: "no_supported_evidence" }], status: "unsupported", citationCellHash: citationCellHash(""),
      renderedCitations: [], policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
      retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false } }], summary: {} }),
  } };
  const structure = STRUCTURE();
  const baseline = BASELINE();
  const groups = [{ operation: "REFINE", targetSection: "learning_plan", authorization: { mode: "cells", cells: ["0:refs"] },
    changes: { 0: { refs: composeCatalogCitation(V1) } } }];
  const events = [];
  try {
    await finalizeScopedCitationGroups(groups, baseline, structure, { course: { title: "Research Methods" },
      citationRequest: defaultCitationRequest(), onEvent: (type, message) => events.push({ type, message }) });
    assert.equal(groups[0].metadata.overMatchNotice, undefined);
    assert.ok(!events.some(entry => entry.type === "over_match_notice"));
    assert.ok(events.some(entry => entry.type === "evidence_gate"), "the honest zero-match refusal event is emitted");
    assert.equal(groups[0].metadata.referenceMapping, undefined, "no mapping is installed for a zero-match");
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
});

// ---------------------------------------------------------------------------
// FIX B — empty-instruction segment scope
// ---------------------------------------------------------------------------

async function capturePlanOptions({ emptyInstructionSegment, currentRows }) {
  const structure = STRUCTURE();
  const result = { references: "", learning_plan: currentRows.map(row => ({ ...row })) };
  const currentContents = { references: "", learning_plan: currentRows };
  const cached = require.cache[plannerPath];
  const originalResolver = bookLookup.resolveCatalogCandidates;
  bookLookup.resolveCatalogCandidates = async () => [];
  let captured = null;
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (rows, columns, opts) => { captured = opts; return null; },
  } };
  try {
    await planSectionReferenceCitations(result, structure, { currentContents, allowedKeys: ["learning_plan"],
      instruction: "", citationRequest: defaultCitationRequest(), emptyInstructionSegment });
    return captured;
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
}

const PLAN_ROWS = () => [
  { _rowId: "r0", week: "Week 1", topic: "Orientation", refs: "", care: false },
  { _rowId: "r1", week: "Weeks 2-3", topic: "Research ethics", refs: "Oates. 2022. Research methods.", care: false },
  { _rowId: "r2", week: "Week 10", topic: "CARE WEEK", refs: "", care: true },
  { _rowId: "r3", week: "Weeks 6-7", topic: "Needs assessment", refs: "", care: false },
];

test("M2: empty-instruction segment regen scopes the week-gap to empty, non-CARE rows", async () => {
  const opts = await capturePlanOptions({ emptyInstructionSegment: true, currentRows: PLAN_ROWS() });
  assert.ok(opts, "the planner was reached");
  assert.equal(opts.noSelectionWeekAdd, true, "week-gap replay is enabled");
  assert.deepEqual([...opts.writableRowIndices].sort((a, b) => a - b), [0, 3], "only saved-empty, non-CARE rows");
});

test("M2: the derived scope is absent when the flag is off (full/selected paths untouched)", async () => {
  const opts = await capturePlanOptions({ emptyInstructionSegment: false, currentRows: PLAN_ROWS() });
  assert.equal(opts.noSelectionWeekAdd, false);
  assert.equal(opts.writableRowIndices, undefined);
});

test("M2: an explicit named-week scope still wins over the derived scope", async () => {
  const structure = STRUCTURE();
  const rows = PLAN_ROWS();
  const result = { references: "", learning_plan: rows.map(row => ({ ...row })) };
  const cached = require.cache[plannerPath];
  const originalResolver = bookLookup.resolveCatalogCandidates;
  bookLookup.resolveCatalogCandidates = async () => [];
  let captured = null;
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async (r, c, opts) => { captured = opts; return null; },
  } };
  try {
    await planSectionReferenceCitations(result, structure, { currentContents: { references: "", learning_plan: rows },
      allowedKeys: ["learning_plan"], instruction: "", citationRequest: defaultCitationRequest(),
      emptyInstructionSegment: true, scopedRowIndices: { learning_plan: [3] } });
    assert.equal(captured.noSelectionWeekAdd, true);
    assert.deepEqual([...captured.writableRowIndices], [3]);
  } finally {
    require.cache[plannerPath] = cached;
    bookLookup.resolveCatalogCandidates = originalResolver;
  }
});

// ---------------------------------------------------------------------------
// FIX C — boundary-respecting evidence trims
// ---------------------------------------------------------------------------

test("M4: a long catalog citation never shows a cut URL", () => {
  // Long enough that URL + identity cannot fit inside the 240-char cap.
  const long = catalogBook("u1", 29748, {
    title: "Researching information systems and computing: a comprehensive guide to research methods, design thinking, contemporary scholarly practice and academic writing",
    publisher: "SAGE Publications Ltd, 1 Oliver's Yard, 55 City Road, London EC1Y 1SP, United Kingdom",
    authors: [{ name: "Oates, Briony J." }],
    description: "A handbook.".repeat(30),
  });
  const composed = composeCatalogCitation(long);
  assert.ok(composed.length > EVIDENCE_BOUNDS.citationLineMax, "fixture actually overflows the cap");
  const line = citationLine(long);
  assert.ok(line, "a bounded line is still produced");
  assert.ok(line.length <= EVIDENCE_BOUNDS.citationLineMax, "bounded");
  assert.ok(!/https?:\/\/\S*…/.test(line), "no half URL survives");
  assert.ok(!line.includes("biblionumber"), "the whole URL was dropped, not cut");
  assert.ok(line.endsWith("…"), "truncation is visible");
  assert.equal(line, citationLine(long), "deterministic");
  assert.ok(composed.startsWith(line.slice(0, -1)), "cut back to a word boundary of the composed citation");
});

test("M5: ToC and description windows cut at word boundaries", () => {
  const toc = `Chapter one introduction -- ${"long topic vocabulary ".repeat(20)}`;
  const bookWithToc = catalogBook("t1", 10, { rawData: { tableOfContents: [toc] } });
  const picked = selectBestTocLine(bookWithToc, "topic vocabulary");
  assert.ok(picked && picked.endsWith("…"), "visible truncation");
  assert.ok(picked.length <= EVIDENCE_BOUNDS.tocLineMax);
  const body = picked.slice(0, -1);
  assert.ok(toc.startsWith(body), "prefix is verbatim");
  assert.ok(toc[body.length] === " " || toc[body.length] === undefined, "next char is a word boundary");

  const description = `${"Introduction ".repeat(30)}topic vocabulary${" notes".repeat(60)}`;
  const window = selectDescriptionWindow(catalogBook("d1", 11, { description }), "topic vocabulary");
  assert.ok(window && window.length <= EVIDENCE_BOUNDS.descriptionWindow);
  assert.equal(window, selectDescriptionWindow(catalogBook("d2", 11, { description }), "topic vocabulary"), "deterministic");
});

test("M4/M5: short evidence is emitted verbatim (no gratuitous ellipsis)", () => {
  const short = catalogBook("s1", 12, { title: "A short title", rawData: { tableOfContents: ["Introduction -- Methods"] }, description: "A short description." });
  assert.equal(citationLine(short), composeCatalogCitation(short));
  assert.equal(selectBestTocLine(short, "methods"), "Introduction -- Methods");
  assert.equal(selectDescriptionWindow(short, "short"), "A short description.");
});
