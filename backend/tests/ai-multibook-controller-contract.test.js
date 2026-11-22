"use strict";

// Controlled controller-level contract for §81 multi-book partial success.
//
// This is the deterministic replay of the live O4 shape: three instructor
// selected books, a model that emits Case Studies + Oates and omits
// Requirements Engineering, and an evidence gate that supports Case Studies
// but refuses Oates. ONLY the two external decisions are stubbed:
//   1. the model boundary (scope plan + bounded value generation), and
//   2. the evidence/judge boundary (the planner's supported-source mapping).
// The real operation-run -> finalizeScopedCitationGroups -> proposal
// validation / requiresClarification chain is executed unchanged.

const test = require("node:test");
const assert = require("node:assert/strict");
const { runAuthorizedUpdate } = require("../src/modules/ai/generation/update-run");
const { finalizeScopedCitationGroups } = require("../src/modules/ai/generation/reference-postprocess");
const proposalService = require("../src/modules/ai/generation/proposal-service");
const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { citationCellHash, catalogSourceFingerprint } = require("../src/modules/ai/references/topic-citation-bindings");
const { CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION } = require("@syllabus-system/shared");
const { matchesFormattedCitation } = require("../src/modules/ai/references/citation-matching");
const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const bookLookup = require("../src/modules/book-lookup");

const plannerPath = require.resolve("../src/modules/ai/references/topic-citation-planner");

// The exact three records from the live O4 request, with their real
// bibliographic facts (catalog IDs are the authority, not the displayed text).
const OATES = {
  id: "cmu1l8hb902zuf18kkqey5d7g", title: "Researching information systems and computing",
  publishYear: 2022, publisher: "SAGE", authors: [{ name: "Oates, Briony J." }],
  sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29748"],
};
const CASE_STUDIES = {
  id: "cmu1poagp0c6lf18kcsys135p", title: "Case studies in needs assessment",
  publishYear: 2020, publisher: "SAGE", authors: [{ name: "Russ-Eft, Darlene F" }, { name: "Sleezer, Catherine M" }],
  sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734"],
};
const REQUIREMENTS = {
  id: "cmtsgcsbb008zcz8kjjm3tzml", title: "Requirements engineering for software and systems",
  publishYear: 2022, publisher: "CRC Press", authors: [{ name: "Laplante, Phillip A." }],
  sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29236"],
};
const SELECTED = [OATES, CASE_STUDIES, REQUIREMENTS];
const OATES_LINE = composeCatalogCitation(OATES);
const CASE_LINE = composeCatalogCitation(CASE_STUDIES);
const REQS_LINE = composeCatalogCitation(REQUIREMENTS);

const INSTRUCTION = "add reference citation for week 6-7 in the learning plan";
const TOPIC = "Stakeholder Needs Assessment and Evaluation of Scholarly Works";
const ROW_ID = "11111111-2222-4333-8444-555555555555";

function planStructure() {
  return {
    variables: [{ name: "references", semantic: { role: "references", confirmed: true }, referencePurpose: "additional" }],
    loops: [{ name: "learning_plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
      { name: "week", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
      { name: "topic", binding: "learning_content", semantic: { confirmed: true, role: "learning_content" } },
      { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
    ] }],
  };
}

function currentContents(references = "") {
  return { references: "", learning_plan: [
    { _rowId: ROW_ID, _sdgIds: "[]", week: "Weeks 6-7", topic: TOPIC, references },
  ] };
}

function biblioIds(book) {
  return (book.sourceUrls ?? []).map(url => `b:${url.match(/biblionumber=(\d+)/)?.[1]}`).filter(id => id !== "b:undefined");
}

// The catalog boundary: resolve a line / id / book id to the authoritative
// records. Identity comes from the biblionumber link, never from title text,
// so a look-alike with a different biblionumber cannot be mistaken for it.
function resolverFor(catalog) {
  return async ({ citationTexts = [], bookIds = [], citationIds = [] } = {}) => catalog.filter(book =>
    bookIds.includes(book.id) ||
    biblioIds(book).some(id => citationIds.includes(id)) ||
    citationTexts.some(line => composeCatalogCitation(book) === line ||
      matchesFormattedCitation(line, { title: book.title, year: book.publishYear,
        citation: [composeCatalogCitation(book), ...(book.sourceUrls ?? [])].join(" ") })));
}

function plannerMapping({ books, supportedIds, status }) {
  const supported = books.filter(book => supportedIds.includes(book.id));
  const renderedCitations = supported.map(composeCatalogCitation);
  const renderedCell = renderedCitations.join("\n\n");
  const shortfall = books.length > supported.length;
  // The judge's component matrix: one covered component per supported source
  // and one uncovered component for a refused source. This keeps the real
  // mapping invariant (an uncovered component must be recorded as a gap).
  const components = shortfall
    ? [{ id: "t1:c1", phrase: TOPIC }, { id: "t1:c2", phrase: "Needs assessment techniques" }]
    : [{ id: "t1:c1", phrase: TOPIC }];
  return {
    contractVersion: CITATION_MAPPING_VERSION, sourceMembership: "weekly", rowId: ROW_ID, rowIndex: 0,
    topicField: "topic", topicHash: "a".repeat(24), topicText: TOPIC, classification: "instructional",
    topics: [{ id: "t1", text: TOPIC, hash: "b".repeat(24), components }],
    sources: supported.map(book => ({ kind: "catalog", sourceId: book.id, bookId: book.id, citationId: `b:${biblioIds(book)[0]?.slice(2)}`,
      title: book.title, identityFingerprint: catalogSourceFingerprint(book), role: "credited",
      campus: book.sourceTags.includes("CSPC_LIBRARY"), inBibliography: false })),
    evidence: supported.map(book => ({ evidenceId: `e:${book.id}`, sourceId: book.id, basis: "catalog_title",
      contentHash: "c".repeat(64), text: book.title, locator: null })),
    assignments: supported.map(book => ({ componentId: "t1:c1", sourceId: book.id, evidenceId: `e:${book.id}`,
      basis: "catalog_title", method: "direct_phrase", quote: book.title })),
    gaps: shortfall ? [{ componentId: "t1:c2", phrase: "Needs assessment techniques", status: "unsupported", reason: "no_supported_evidence" }] : [],
    status: status ?? (shortfall ? "partial" : "complete"),
    citationCellHash: citationCellHash(renderedCell), renderedCell, renderedCitations,
    policyVersion: CITATION_POLICY_VERSION, courseContextHash: null,
    retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
  };
}

// Runs the real controller chain with only the model and the judge stubbed.
// `emittedAttempts` is the exact cell text the model returns on attempt 0/1;
// `supportedIds` is the judge's supported-source decision for the emitted set.
async function runController({ emittedAttempts, supportedIds, catalog = SELECTED, withTopic = true }) {
  const valueCalls = [];
  const events = [];
  const callModel = async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      const cell = input.catalogue[0].rows[0].cells[withTopic ? 2 : 1];
      return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
        { kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
          mark: null, listType: null, count: 3, instruction: "Add the selected books as core readings." }] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
    const index = valueCalls.length;
    valueCalls.push(input.feedback ?? []);
    const value = emittedAttempts[Math.min(index, emittedAttempts.length - 1)];
    return { values: [{ operationId: input.tasks[0].operation.id, value }], relatedPairs: [] };
  };
  const structure = planStructure();
  const base = currentContents();
  const originalResolver = bookLookup.resolveCatalogCandidates;
  const cachedPlanner = require.cache[plannerPath];
  bookLookup.resolveCatalogCandidates = resolverFor(catalog);
  require.cache[plannerPath] = { id: plannerPath, filename: plannerPath, loaded: true, exports: {
    planWeeklyCitations: async rows => ({ mappings: [plannerMapping({ books: SELECTED.filter(book =>
      rows[0].references.includes(composeCatalogCitation(book)) || rows[0].references.includes(book.title)),
      supportedIds })], summary: {} }),
  } };
  let engine;
  let finalizeOptions;
  let finalizeError;
  try {
    engine = await runAuthorizedUpdate({
      operationVersion: 3, instruction: INSTRUCTION, includeKeys: ["learning_plan"],
      currentContents: base, structure, course: { title: "Methods of Research" }, curriculumContext: {},
      priorityBooks: SELECTED, exclusiveBooks: true, deps: { callModel }, onEvent: (type, message) => events.push({ type, message }),
    });
    finalizeOptions = { course: { title: "Methods of Research" }, instruction: INSTRUCTION, callModel,
      onEvent: (type, message) => events.push({ type, message }), catalogEvidence: {}, priorityBooks: SELECTED, exclusiveBooks: true };
    await finalizeScopedCitationGroups(engine.groups, base, structure, finalizeOptions);
  } catch (error) {
    finalizeError = error;
  } finally {
    bookLookup.resolveCatalogCandidates = originalResolver;
    if (cachedPlanner) require.cache[plannerPath] = cachedPlanner;
    else delete require.cache[plannerPath];
  }
  if (finalizeError) return { finalizeError, events, valueCalls };

  // Reproduce the service's post-validation composition exactly (the small
  // deterministic glue in ai.service.js::runAuthorizedUpdatePath).
  const question = finalizeOptions.partialFulfillment?.question ?? engine.selectionShortfall?.question;
  const proposal = proposalService.createProposal({
    instruction: INSTRUCTION, template: structure, course: { title: "Methods of Research" },
    baselineContents: base, groups: engine.groups, changes: engine.groups[0]?.changes ?? null,
    clarification: question ?? null,
  });
  const val = proposalService.validateProposal(proposal, base, { structure, constraintGroups: true });
  const cell = val.candidateContents.learning_plan?.[0]?.references ?? "";
  proposal.validationErrors = val.errors;
  const changeSet = engine.groups[0]?.changes;
  const emptyChangeSet = !changeSet || (Array.isArray(changeSet.values) ? changeSet.values.length === 0
    : Array.isArray(changeSet) ? changeSet.length === 0 : Object.keys(changeSet).length === 0);
  if (question && (emptyChangeSet || engine.selectionShortfall?.question)) {
    proposal.requiresClarification = true;
    proposal.clarificationPrompt = engine.selectionShortfall?.prompt ??
      `${question.bookIds.length} selected book(s) could not be supported and no reviewable change was produced.`;
  }
  return { proposal, valid: val.valid, cell, engine, finalizeOptions, events, valueCalls };
}

// What the reviewer actually receives after the DB round-trip: the group
// metadata clarification is the persisted surface (proposal-service.fromRecord).
function persistedClarification(proposal) {
  const record = { ...proposal, id: proposal.proposalId,
    groups: JSON.stringify(proposal.groups), createdAt: proposal.createdAt, expiresAt: proposal.expiresAt };
  return proposalService.fromRecord(record).clarification;
}

test("O4 shape: emitted Case Studies + Oates, Oates refused, Reqs omitted -> 1 op + [Oates, Reqs] card", async () => {
  const emitted = `${CASE_LINE}\n${OATES_LINE}`;
  const { proposal, valid, cell, finalizeError, engine, finalizeOptions, events } = await runController({
    emittedAttempts: [emitted, emitted], supportedIds: [CASE_STUDIES.id],
  });
  assert.equal(finalizeError, undefined, `finalizer threw: ${finalizeError?.message}`);
  assert.equal(valid, true, `invalid proposal: ${proposal?.validationErrors?.join(" ")}`);
  const group = proposal.groups[0];
  assert.equal(group.authorization.operations.length, 1, "exactly one reviewable operation");
  assert.ok(cell.includes(CASE_LINE), "the Case Studies citation is committed verbatim, by catalog ID");
  assert.ok(!cell.includes(OATES_LINE), "the evidence-refused Oates citation is not committed");
  assert.ok(!cell.includes(REQS_LINE), "the omitted Requirements Engineering citation is not fabricated");
  const card = persistedClarification(proposal);
  assert.ok(card, "a clarification card is persisted");
  assert.deepEqual(card.bookIds, [OATES.id, REQUIREMENTS.id], "unsupported Oates + missing Reqs, not just one");
  assert.deepEqual(card.supportedBookIds, [CASE_STUDIES.id]);
  assert.equal(card.reason, "requested_addition_count_unmet");
  assert.deepEqual(card.options, ["exclude", "move_to_additional", "include_anyway"]);
  assert.equal(proposal.requiresClarification, true);
  assert.match(proposal.clarificationPrompt, /Added .*; these selected books could not be added:/);
  assert.deepEqual(engine.selectionShortfall?.question?.bookIds, [REQUIREMENTS.id], "the engine saw only the omitted book");
  assert.deepEqual(finalizeOptions.partialFulfillment?.question?.bookIds, [OATES.id, REQUIREMENTS.id],
    "the gate's card carries both the refused book and the engine's omitted book");
  assert.deepEqual(proposal.clarification?.bookIds, [OATES.id, REQUIREMENTS.id], "the in-memory and persisted cards agree");
  assert.ok(events.some(event => event.type === "partial_fulfillment"), "the partial-fulfillment event fired");
  assert.ok(!events.some(event => event.type === "failed"), "no terminal failure");
  assert.ok(!JSON.stringify(proposal).includes("INVALID_GENERATION"), "no INVALID_GENERATION");
});

test("all three supported -> 3 citations, no clarification", async () => {
  const emitted = [CASE_LINE, OATES_LINE, REQS_LINE].join("\n");
  const { proposal, valid, cell, finalizeError } = await runController({
    emittedAttempts: [emitted], supportedIds: SELECTED.map(book => book.id),
  });
  assert.equal(finalizeError, undefined);
  assert.equal(valid, true);
  assert.equal(proposal.groups[0].authorization.operations.length, 1);
  for (const line of [CASE_LINE, OATES_LINE, REQS_LINE]) assert.ok(cell.includes(line), `${line} is committed`);
  assert.equal(persistedClarification(proposal), undefined, "no card on a full match");
  assert.notEqual(proposal.requiresClarification, true);
});

test("only unsupported books emitted -> zero-match branch, 0 operations, honest card", async () => {
  const emitted = `${OATES_LINE}\n${REQS_LINE}`;
  const { proposal, valid, cell, finalizeError, finalizeOptions } = await runController({
    emittedAttempts: [emitted, emitted], supportedIds: [],
  });
  assert.equal(finalizeError, undefined, `finalizer threw: ${finalizeError?.message}`);
  assert.equal(valid, true);
  assert.equal(proposal.groups[0].authorization.operations.length, 0, "a zero-match proposal has no operation");
  assert.equal(cell, "", "the saved cell is unchanged");
  assert.match(finalizeOptions.partialFulfillment?.refusalMessage ?? "", /0 could be matched to supported/);
  const card = persistedClarification(proposal);
  assert.ok(card, "a zero-match card is still reachable for include_anyway");
  assert.deepEqual(card.bookIds, [OATES.id, REQUIREMENTS.id, CASE_STUDIES.id],
    "the two emitted unsupported books plus the omitted third are all named");
  assert.equal(proposal.requiresClarification, true);
});

test("humanized + raw pair of the same selected book commits one canonical citation", async () => {
  // The model emits the same record twice: once humanized (short author span
  // "Russ-Eft et al.") and once in the raw catalog form ("Russ-Eft, Darlene F,
  // Sleezer, Catherine M"). Both resolve to the same catalog ID; the weekly
  // dedup must keep exactly one line, not two. (Markup is not used: a plain
  // text operation cannot introduce <em>.)
  const humanized = canonicalCitation(CASE_STUDIES);
  const emitted = `${humanized}\n${CASE_LINE}\n${OATES_LINE}`;
  const { proposal, valid, cell, finalizeError } = await runController({
    emittedAttempts: [emitted, emitted], supportedIds: [CASE_STUDIES.id],
  });
  assert.equal(finalizeError, undefined, `finalizer threw: ${finalizeError?.message}`);
  assert.equal(valid, true);
  assert.equal(proposal.groups[0].authorization.operations.length, 1);
  assert.equal((cell.match(/biblionumber=11734/g) ?? []).length, 1, "the one record is cited once");
  assert.ok(!cell.includes(composeCatalogCitation(OATES)), "Oates is still refused");
  assert.deepEqual(persistedClarification(proposal).bookIds, [OATES.id, REQUIREMENTS.id]);
});

test("duplicate catalog ID in the emitted cell is deduped to one citation", async () => {
  const emitted = `${CASE_LINE}\n${CASE_LINE}\n${OATES_LINE}`;
  const { proposal, valid, cell, finalizeError } = await runController({
    emittedAttempts: [emitted, emitted], supportedIds: [CASE_STUDIES.id],
  });
  assert.equal(finalizeError, undefined, `finalizer threw: ${finalizeError?.message}`);
  assert.equal(valid, true);
  assert.equal(proposal.groups[0].authorization.operations.length, 1);
  assert.equal((cell.match(/biblionumber=11734/g) ?? []).length, 1, "the repeated ID appears once");
  assert.deepEqual(persistedClarification(proposal).bookIds, [OATES.id, REQUIREMENTS.id]);
});

test("a look-alike with a different biblionumber is not mistaken for the selected book", async () => {
  // Same authors/title/year/publisher as the selected Case Studies record but
  // a different catalog link. Identity is the catalog ID: the look-alike must
  // be refused, never committed as the selected book.
  const lookalike = { ...CASE_STUDIES, id: "lookalike-11735",
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11735"] };
  const emitted = `${composeCatalogCitation(lookalike)}\n${OATES_LINE}`;
  const { proposal, finalizeError } = await runController({
    emittedAttempts: [emitted, emitted], supportedIds: [CASE_STUDIES.id], catalog: [...SELECTED, lookalike],
  });
  const message = finalizeError?.message ?? proposal?.validationErrors?.join(" ") ?? "";
  assert.match(message, /preserve verified catalog titles|not in the instructor-selected books|could not be resolved/,
    "the look-alike is refused by the real chain");
  assert.ok(!proposal, "no proposal commits the look-alike citation");
});
