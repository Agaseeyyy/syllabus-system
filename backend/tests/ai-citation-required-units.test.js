"use strict";

// v6 citation-coverage contract (CITATION-GAP.md): explicitly requested
// concepts are carried into week planning as authored required units, each
// unit is judged independently against the week's existing supported evidence,
// and an uncited unit produces a named gap instead of a false `complete`.
//
// These run the REAL planner, the REAL citation-assessment run and the REAL
// evaluator with a fake model response. No live model and no database.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const originalLoad = Module._load;
Module._load = function (request, parent, ...args) {
  if (request.endsWith("shared/lib/db")) return { prisma: { book: { findMany: async () => [] } } };
  return originalLoad.call(this, request, parent, ...args);
};
const { planWeeklyCitations } = require("../src/modules/ai/references/topic-citation-planner");
const { validateRowMapping, reviewFromMapping, RowMappingSchema, rowStatusFromCoverage } = require("../src/modules/ai/references/topic-citation-bindings");
const { capOverMatchedMapping, planSectionReferenceCitations } = require("../src/modules/ai/generation/reference-postprocess");
const { extractRequestedConcepts } = require("../src/modules/ai/generation/requested-concepts");
Module._load = originalLoad;

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs" };
const COURSE = { title: "Methods of Research in Computing", code: "ITA 315",
  description: "Procedures and techniques on evaluation and assessment of published scholarly works in computing." };

const GAD_UNIT = "Gender and Development (GAD) policy and gender-responsive research practice";
const AI_UNIT = "Responsible use of AI in research and academic writing";
const INSTRUCTION = "Emphasize GAD (Gender and Development) policy and responsible use of AI in research and academic writing.";
const CONCEPTS = extractRequestedConcepts(INSTRUCTION);

const gadAiRow = () => ({
  week: "Week 1",
  topic: "<p><strong>Course Orientation and Foundations of Research in Computing</strong></p><ul>" +
    `<li>${GAD_UNIT}</li><li>${AI_UNIT}</li>` +
    "<li>Purpose and products of research in computing</li>" +
    "<li>Overview of the research process and its phases</li></ul>",
  refs: "",
});

function book(id, title, overrides = {}) {
  return { id, title, subtitle: overrides.subtitle ?? null,
    description: overrides.description ?? "A study of research practices and their evaluation.",
    publishYear: 2023, publisher: "SAGE", isbn10: null, isbn13: null,
    sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${overrides.biblio ?? 29283}`],
    rawData: { tableOfContents: overrides.tableOfContents ?? ["Introduction -- Research design -- Critical appraisal."] },
    authors: [{ name: "Dane, Francis C." }] };
}

const genericBook = () => book("oates", "Researching information systems and computing", {
  tableOfContents: ["The purpose and products of research -- Overview of the research process"],
});
const gadBook = () => book("gad-book", "Gender and development", {
  biblio: 29284,
  description: "Gender and development in policy and development practice.",
  tableOfContents: ["Gender and development -- Policy -- Development practice"],
});

// Fake judge. Week scope accepts the generic title for ONE constituent
// (partial_component). Component scope (required-unit checks) accepts the GAD
// unit only when the supported record actually names gender and development.
function fakeJudge({ unitFailure = null } = {}) {
  return async ({ syllabusPrompt, systemPrompt }) => {
    const payload = JSON.parse(syllabusPrompt);
    const weekScopeCall = /scheduled week's topic scope/.test(String(systemPrompt ?? ""));
    const decisions = [];
    for (const item of payload.cases ?? []) {
      const week = weekScopeCall;
      if (!week && unitFailure) throw new Error(unitFailure);
      if (week) {
        const supported = item.evidenceBasis === "catalog_title";
        decisions.push(supported
          ? { id: item.id, verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
            coverageRelation: "partial_component", reason: "Names one substantive constituent of the week.",
            quote: item.evidence.slice(0, 40) }
          : { id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
            coverageRelation: "none", reason: "No substantive treatment of the week scope." });
        continue;
      }
      const isGadUnit = /GAD|Gender and Development/i.test(item.topic);
      const namesGad = /gender and development|GAD/i.test(item.evidence);
      decisions.push(isGadUnit && namesGad
        ? { id: item.id, verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
          coverageRelation: "full_component", reason: "The record establishes the required GAD practice.",
          quote: item.evidence.slice(0, 24) }
        : { id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
          coverageRelation: "none", reason: "The record does not establish this requested unit." });
    }
    return { decisions };
  };
}

async function plan({ row = gadAiRow(), books = [genericBook()], requestedConcepts, judge = fakeJudge() } = {}) {
  const seenCases = [];
  const callModel = async args => {
    const payload = JSON.parse(args.syllabusPrompt);
    for (const item of payload.cases ?? []) seenCases.push({ topic: item.topic, evidence: item.evidence });
    return judge(args);
  };
  const out = await planWeeklyCitations([row], COLUMNS, {
    citationScope: "week", selectedBooks: books, priorityBookIds: books.map(item => item.id),
    exclusiveBooks: true, referenceText: "", courseSubject: COURSE, callModel,
    ...(requestedConcepts ? { requestedConcepts } : {}),
  });
  return { out, mapping: out?.mappings?.[0], seenCases };
}

test("B: requested GAD/AI units are independently judged and named as gaps", async () => {
  const { mapping, seenCases } = await plan({ requestedConcepts: CONCEPTS });
  assert.ok(mapping, "the week still produces a mapping");
  assert.deepEqual(mapping.topics[0].requiredUnits.map(unit => unit.text), [GAD_UNIT, AI_UNIT]);
  assert.equal(mapping.status, "partial");
  assert.ok(mapping.assignments.length > 0, "the generic source remains assigned to the week");
  const unitGaps = mapping.gaps.filter(gap => gap.unitId);
  assert.deepEqual(unitGaps.map(gap => [gap.componentId, gap.unitId, gap.phrase, gap.status, gap.reason]), [
    ["t1:c1", "u1", GAD_UNIT, "unsupported", "requested_topic_uncited"],
    ["t1:c1", "u2", AI_UNIT, "unsupported", "requested_topic_uncited"],
  ]);
  assert.ok(seenCases.some(item => item.topic === GAD_UNIT), "the GAD unit reached the component-scope judge");
  assert.ok(seenCases.some(item => item.topic === AI_UNIT), "the AI unit reached the component-scope judge");
  const validated = validateRowMapping(mapping);
  assert.ok(validated.ok, validated.error);
  const review = reviewFromMapping(mapping);
  assert.equal(review.advisoryVerdict, "partial");
  assert.equal(review.rowStatus, "partial");
  assert.deepEqual(review.uncoveredSubtopics, [GAD_UNIT, AI_UNIT]);
});

test("B: required units change status/gaps only; the citation assignment set is byte-identical", async () => {
  const baseline = await plan();
  const withConcepts = await plan({ requestedConcepts: CONCEPTS });
  assert.equal(baseline.mapping.status, "complete");
  assert.deepEqual(withConcepts.mapping.assignments, baseline.mapping.assignments);
  assert.deepEqual(withConcepts.mapping.sources, baseline.mapping.sources);
  assert.deepEqual(withConcepts.mapping.evidence, baseline.mapping.evidence);
  assert.deepEqual(withConcepts.mapping.renderedCitations, baseline.mapping.renderedCitations);
  assert.equal(withConcepts.mapping.citationCellHash, baseline.mapping.citationCellHash);
});

test("D: a genuinely covering GAD source clears that unit's gap; the AI unit still gaps", async () => {
  const { mapping } = await plan({ books: [genericBook(), gadBook()], requestedConcepts: CONCEPTS });
  assert.ok(mapping.sources.some(source => source.bookId === "gad-book"), "the GAD source is assigned");
  const unitGaps = mapping.gaps.filter(gap => gap.unitId);
  assert.deepEqual(unitGaps.map(gap => gap.unitId), ["u2"]);
  assert.equal(unitGaps[0].phrase, AI_UNIT);
  assert.equal(mapping.status, "partial");
  assert.ok(validateRowMapping(mapping).ok);
});

test("no requested concepts keeps the v5 shape: no requiredUnits, no unit judge cases, complete unchanged", async () => {
  const { mapping, seenCases } = await plan();
  assert.equal(Object.hasOwn(mapping.topics[0], "requiredUnits"), false);
  assert.equal(mapping.status, "complete");
  assert.deepEqual(mapping.gaps, []);
  assert.equal(seenCases.some(item => item.topic === GAD_UNIT || item.topic === AI_UNIT), false,
    "no required-unit judge call was made");
  assert.ok(validateRowMapping(mapping).ok);
});

test("a required unit with only unavailable judge verdicts is an unavailable gap, never complete", async () => {
  const { mapping } = await plan({ requestedConcepts: CONCEPTS, judge: fakeJudge({ unitFailure: "unit judge unavailable" }) });
  const unitGaps = mapping.gaps.filter(gap => gap.unitId);
  assert.deepEqual(unitGaps.map(gap => gap.status), ["unavailable", "unavailable"]);
  assert.ok(unitGaps.every(gap => gap.reason === "requested_topic_uncited"));
  assert.equal(mapping.status, "partial");
  assert.ok(validateRowMapping(mapping).ok);
});

test("status rule: an unavailable unit gap with assignments is partial, never unavailable", () => {
  const unitGap = { componentId: "t1:c1", unitId: "u1", phrase: GAD_UNIT, status: "unavailable", reason: "requested_topic_uncited" };
  assert.equal(rowStatusFromCoverage({ gaps: [unitGap], assignments: [{ componentId: "t1:c1" }] }), "partial");
  assert.equal(rowStatusFromCoverage({ gaps: [unitGap], assignments: [] }), "unavailable");
  assert.equal(rowStatusFromCoverage({ gaps: [{ ...unitGap, status: "unsupported" }], assignments: [] }), "unsupported");
  assert.equal(rowStatusFromCoverage({ gaps: [], assignments: [{ componentId: "t1:c1" }] }), "complete");
});

test("single-unit required unit is re-judged under component scope instead of trusting the week verdict", async () => {
  const row = { week: "Week 1", topic: "<p>Responsible use of AI in research and academic writing</p>", refs: "" };
  const judge = async ({ syllabusPrompt, systemPrompt }) => {
    const weekScopeCall = /scheduled week's topic scope/.test(String(systemPrompt ?? ""));
    const payload = JSON.parse(syllabusPrompt);
    return { decisions: (payload.cases ?? []).map(item => weekScopeCall
      ? { id: item.id, verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
        coverageRelation: "partial_component", reason: "Names one substantive part of the single authored unit.",
        quote: item.evidence.slice(0, 40) }
      : { id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
        coverageRelation: "none", reason: "Partial week coverage cannot establish the whole unit at component scope." }) };
  };
  const { mapping } = await plan({ row, books: [genericBook()], requestedConcepts: CONCEPTS, judge });
  assert.deepEqual(mapping.topics[0].requiredUnits.map(unit => unit.text),
    ["Responsible use of AI in research and academic writing"]);
  assert.equal(mapping.status, "partial");
  assert.deepEqual(mapping.gaps.filter(gap => gap.unitId).map(gap => [gap.unitId, gap.status]), [["u1", "unsupported"]]);
});

test("validateRowMapping accepts a valid unit gap and rejects bad ids, phrases, duplicates and complete", async () => {
  const { mapping } = await plan({ requestedConcepts: CONCEPTS });
  assert.equal(RowMappingSchema.safeParse(mapping).success, true);
  assert.ok(validateRowMapping(mapping).ok);

  const badId = structuredClone(mapping);
  badId.gaps.find(gap => gap.unitId).unitId = "u99";
  assert.equal(validateRowMapping(badId).ok, false);
  assert.match(validateRowMapping(badId).error, /unknown required unit/);

  const badPhrase = structuredClone(mapping);
  badPhrase.gaps.find(gap => gap.unitId).phrase = "A rewritten topic";
  assert.equal(validateRowMapping(badPhrase).ok, false);
  assert.match(validateRowMapping(badPhrase).error, /does not match its required unit/);

  const duplicate = structuredClone(mapping);
  duplicate.gaps.push({ ...duplicate.gaps.find(gap => gap.unitId) });
  assert.equal(validateRowMapping(duplicate).ok, false);
  assert.match(validateRowMapping(duplicate).error, /duplicate unit gap/);

  const complete = structuredClone(mapping);
  complete.status = "complete";
  assert.equal(validateRowMapping(complete).ok, false);
});

test("planSectionReferenceCitations derives requested concepts from the instruction", async () => {
  const Module = require("node:module");
  const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
  const original = Module._load;
  let captured = null;
  try {
    Module._load = function (request, parent, ...args) {
      if (request === "../references/topic-citation-planner" &&
        String(parent?.filename ?? "").endsWith("reference-postprocess.js")) {
        return { planWeeklyCitations: async (_rows, _columns, options) => { captured = options; return null; } };
      }
      return original.call(this, request, parent, ...args);
    };
    const structure = { variables: [], loops: [{
      name: "learning_plan", semantic: { confirmed: true, role: "learning_plan" },
      fields: [
        { name: "week", semantic: { confirmed: true, role: "week_range" } },
        { name: "topic", semantic: { confirmed: true, role: "learning_content" } },
        { name: "refs", semantic: { confirmed: true, role: "references" } },
      ],
    }] };
    await planSectionReferenceCitations({ learning_plan: [gadAiRow()] }, structure, {
      instruction: INSTRUCTION, citationRequest: defaultCitationRequest(),
      callModel: async () => { throw new Error("unexpected model call"); }, onEvent: () => {},
    });
  } finally {
    Module._load = original;
  }
  assert.ok(captured, "the planner was called");
  assert.deepEqual(captured.requestedConcepts, CONCEPTS);
  assert.equal(captured.requirements.length, 1);
});

test("repair path: capOverMatchedMapping keeps a unit gap and cannot restore complete", async () => {
  const { mapping } = await plan({ requestedConcepts: CONCEPTS });
  const result = capOverMatchedMapping({ mapping,
    expectedSourceCount: mapping.sources.length,
    requestedCitations: mapping.renderedCitations,
    priorCitations: [],
    cellLines: mapping.renderedCitations });
  assert.ok(result);
  assert.equal(mapping.gaps.filter(gap => gap.unitId).length, 2, "unit gaps survive the coverage rebuild");
  assert.equal(mapping.status, "partial", "a surviving unit gap never becomes complete");
  assert.ok(validateRowMapping(mapping).ok);
});

// Web-only required units: planner themes become units for rows with verified
// web sources. Book-only rows keep the whole-line a63073cc contract.
const WEB_THEME_UNITS = [{ text: "Responsible AI use" }, { text: "GAD policy" }];
const WEB_LINE = "Responsible AI use and GAD policy based on CHED latest guidelines and memorandum";
const webRow = () => ({ week: "Week 1", topic: `<p><strong>Course Orientation</strong></p><p>${WEB_LINE}</p>`, refs: "" });
function verifiedWebSource(url, title, content) {
  const { createHash } = require("node:crypto");
  return { kind: "web", record: { kind: "web", refId: `W${createHash("sha256").update(url).digest("hex")}`, title, url,
    content, contentHash: createHash("sha256").update(content).digest("hex"), retrievedAt: "2026-11-29T00:00:00.000Z" },
    renderedCitation: `${title}. (n.d.). ${url}` };
}
function webJudge() {
  return async ({ syllabusPrompt, systemPrompt }) => {
    const weekScope = /scheduled week's topic scope/.test(String(systemPrompt ?? ""));
    const payload = JSON.parse(syllabusPrompt);
    return { decisions: (payload.cases ?? []).map(item => {
      const decision = verdict => ({ id: item.id, verdict, sameInstructionalMeaning: verdict === "supported",
        substantiveCoverage: verdict === "supported",
        coverageRelation: verdict === "supported" ? weekScope ? "partial_component" : "full_component" : "none",
        reason: verdict === "supported" ? "Names a requested theme." : "No treatment of this theme.",
        quote: item.evidence.slice(0, 24) });
      const quoted = /gender and development/i.test(item.evidence) ? "Gender and development policy" : "Responsible AI use guidelines";
      const anchored = verdict => ({ ...decision(verdict), ...(verdict === "supported" ? { quote: quoted } : {}) });
      if (weekScope) return anchored("supported");
      if (/responsible ai use/i.test(item.topic)) return anchored("supported");
      if (/gad/i.test(item.topic) && /gender and development/i.test(item.evidence)) return anchored("supported");
      return decision("unsupported");
    }) };
  };
}
async function planWeb({ sources, books = [], themes = [], webConceptUnits = false, requestedConcepts = [], row = null, judge = webJudge() }) {
  const out = await planWeeklyCitations([row ?? webRow()], COLUMNS, {
    citationScope: "week", selectedBooks: books, priorityBookIds: books.map(item => item.id), selectedWebSources: sources, exclusiveBooks: true,
    referenceText: "", courseSubject: COURSE, callModel: judge,
    ...(themes.length ? { webThemes: themes } : {}),
    ...(webConceptUnits ? { webConceptUnits: true } : {}),
    ...(requestedConcepts.length ? { requestedConcepts } : {}),
  });
  return out?.mappings?.[0];
}

// Supports the week scope, refuses every component-scope unit. Used to prove
// the web-only term-presence guard without weakening the actual judge path.
function webUnitRefusal() {
  return async ({ syllabusPrompt, systemPrompt }) => {
    const weekScope = /scheduled week's topic scope/.test(String(systemPrompt ?? ""));
    const payload = JSON.parse(syllabusPrompt);
    return { decisions: (payload.cases ?? []).map(item => weekScope
      ? { id: item.id, verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
        coverageRelation: "partial_component", reason: "Supports one substantive constituent of the week.", quote: item.evidence.slice(0, 24) }
      : { id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
        coverageRelation: "none", reason: "The unit judge refused this phrase." }) };
  };
}

test("web-only: two planner themes with two verified sources produce two covered units", async () => {
  const ai = verifiedWebSource("https://ched.example.org/ai-web", "Responsible AI use", "Responsible AI use guidelines in higher education.");
  const gad = verifiedWebSource("https://ched.example.org/gad-web", "GAD policy", "Gender and development policy guidelines.");
  const mapping = await planWeb({ sources: [ai, gad], themes: WEB_THEME_UNITS, webConceptUnits: true });
  assert.deepEqual(mapping.topics[0].requiredUnits.map(unit => unit.text), ["Responsible AI use", "GAD policy"]);
  assert.deepEqual(mapping.gaps, []);
  assert.equal(mapping.status, "complete");
  assert.ok(mapping.sources.some(source => source.kind === "web" && source.sourceId === ai.record.refId));
  assert.ok(mapping.sources.some(source => source.kind === "web" && source.sourceId === gad.record.refId));
  assert.ok(validateRowMapping(mapping).ok);
});

test("web-only: one verifiable theme is partial, never a complete mapping claiming GAD coverage", async () => {
  const ai = verifiedWebSource("https://ched.example.org/ai-only-web", "Responsible AI use", "Responsible AI use guidelines in higher education.");
  const mapping = await planWeb({ sources: [ai], themes: WEB_THEME_UNITS, webConceptUnits: true });
  assert.deepEqual(mapping.topics[0].requiredUnits.map(unit => unit.text), ["Responsible AI use", "GAD policy"]);
  assert.deepEqual(mapping.gaps.filter(gap => gap.unitId).map(gap => [gap.unitId, gap.phrase, gap.status, gap.reason]),
    [["u2", "GAD policy", "unsupported", "requested_topic_uncited"]]);
  assert.equal(mapping.status, "partial");
  assert.ok(mapping.assignments.length > 0);
  assert.deepEqual(reviewFromMapping(mapping).uncoveredSubtopics, ["GAD policy"]);
  assert.ok(validateRowMapping(mapping).ok);
});

test("web hints on a book-only row keep the exact whole-line unit behavior", async () => {
  const mapping = await planWeb({ sources: [], themes: WEB_THEME_UNITS, webConceptUnits: true,
    requestedConcepts: CONCEPTS, row: gadAiRow() });
  assert.deepEqual(mapping.topics[0].requiredUnits.map(unit => unit.text), [GAD_UNIT, AI_UNIT],
    "book-only rows still use authored whole lines, never planner theme phrases");
  assert.equal(Object.hasOwn(mapping.topics[0], "requiredUnits"), true);
  assert.ok(validateRowMapping(mapping).ok);
});

test("web-only: a refused theme unit is covered when the verified page names every term", async () => {
  const gad = verifiedWebSource("https://ched.example.org/gad-terms", "Commission on Higher Education",
    "Gender and Development (GAD). CHED issued policies and guidelines on gender and development in higher education.");
  const mapping = await planWeb({ sources: [gad], themes: [WEB_THEME_UNITS[1]], webConceptUnits: true, judge: webUnitRefusal() });
  assert.deepEqual(mapping.topics[0].requiredUnits.map(unit => unit.text), ["GAD policy"]);
  assert.deepEqual(mapping.gaps, [], "the verified page names GAD and policies");
  assert.equal(mapping.status, "complete");
  assert.ok(mapping.sources.some(source => source.kind === "web" && source.sourceId === gad.record.refId));
  assert.ok(validateRowMapping(mapping).ok);
});

test("book-only: the same term presence does not rescue a refused catalog unit", async () => {
  const mapping = await planWeb({ sources: [], books: [gadBook()], themes: [], requestedConcepts: CONCEPTS, row: gadAiRow(), judge: webUnitRefusal() });
  const unitGaps = mapping.gaps.filter(gap => gap.unitId);
  assert.deepEqual(unitGaps.map(gap => [gap.unitId, gap.status]), [["u1", "unsupported"], ["u2", "unsupported"]],
    "catalog books never use the web term-presence guard");
  assert.equal(mapping.status, "partial");
  assert.ok(validateRowMapping(mapping).ok);
});

// 645c8ff0 — web-scoped total_limit_exceeded accounting. Duplicate retained
// weekly lines are one physical registry entry; distinct lines still count.
async function policyGapsFor(lines, webSources = []) {
  const row = { week: "Week 1", topic: "<p>Topic</p>", refs: lines.join("\n") };
  const out = await planWeeklyCitations([row], COLUMNS, {
    citationScope: "week", referenceText: lines.join("\n"), weekRowCount: 1,
    ...(webSources.length ? { selectedBooks: [], selectedWebSources: webSources } : {}),
    callModel: async () => ({ decisions: [] }), courseSubject: COURSE,
  });
  return out?.summary?.policyGaps ?? [];
}

test("web-scoped dedupe: repeated retained lines do not trip total_limit_exceeded", async () => {
  const duplicate = "Dup, A. 2024. Same source. Press.";
  const web = verifiedWebSource("https://example.org/web-dedupe", "Web source", "Web source content about the topic.");
  const withWeb = await policyGapsFor(Array(31).fill(duplicate), [web]);
  assert.equal(withWeb.includes("total_limit_exceeded"), false, JSON.stringify(withWeb));
  const bookOnly = await policyGapsFor(Array(31).fill(duplicate));
  assert.equal(bookOnly.includes("total_limit_exceeded"), true, JSON.stringify(bookOnly));
  const distinct = Array.from({ length: 31 }, (_, index) => `Source ${index}, A. 2024. Distinct ${index}. Press.`);
  const mixedWithWeb = await policyGapsFor(distinct, [web]);
  assert.equal(mixedWithWeb.includes("total_limit_exceeded"), true, JSON.stringify(mixedWithWeb));
});

// W1E: the component judge refuses the responsible-AI page even though the
// verified page names every term of that planner theme. Web-only term presence
// must keep it in mapping.sources so the cell and the mapping agree.
function refusingWebThemeJudge({ syllabusPrompt, systemPrompt }) {
  const weekScope = /scheduled week's topic scope/.test(String(systemPrompt ?? ""));
  const payload = JSON.parse(syllabusPrompt);
  return { decisions: (payload.cases ?? []).map(item => {
    const gadEvidence = /gender and development/i.test(item.evidence);
    const aiEvidence = /responsible ai use/i.test(item.evidence);
    const decision = supported => ({ id: item.id, verdict: supported ? "supported" : "unsupported",
      sameInstructionalMeaning: supported, substantiveCoverage: supported,
      coverageRelation: supported ? weekScope ? "partial_component" : "full_component" : "none",
      reason: supported ? "Names a requested theme." : "Judge refuses this theme.",
      ...(supported ? { quote: gadEvidence ? "Gender and development policy" : aiEvidence ? "Responsible AI use guidelines" : item.evidence.slice(0, 24) } : {}) });
    if (weekScope) return decision(true);
    if (/responsible ai use/i.test(item.topic)) return decision(false);
    if (/gad/i.test(item.topic)) return decision(gadEvidence);
    return decision(false);
  }) };
}

test("web-only theme presence keeps a judge-refused verified source in mapping.sources", async () => {
  const ai = verifiedWebSource("https://example.org/pia-responsible-ai",
    "CHED sets guidelines for responsible AI use in higher education",
    "Responsible AI use guidelines in higher education.");
  const gad = verifiedWebSource("https://example.org/ched-gad", "GAD policy",
    "Gender and development policy guidelines.");
  const mapping = await planWeb({ sources: [ai, gad], themes: WEB_THEME_UNITS, webConceptUnits: true,
    judge: refusingWebThemeJudge });
  const sourceIds = mapping.sources.map(source => source.sourceId);
  assert.ok(sourceIds.includes(ai.record.refId), JSON.stringify(sourceIds));
  assert.ok(sourceIds.includes(gad.record.refId), JSON.stringify(sourceIds));
  assert.deepEqual(mapping.gaps, []);
  assert.equal(mapping.status, "complete");
  assert.equal(mapping.renderedCitations.length, 2);
  assert.ok(mapping.renderedCitations.some(line => /responsible AI use/i.test(line)));
  assert.ok(mapping.renderedCitations.some(line => /GAD policy/i.test(line)));
  assert.ok(validateRowMapping(mapping).ok);
});

test("a catalog source with the same theme terms is not rescued when the judge refuses it", async () => {
  const termBook = book("term-book", "Responsible AI use", { biblio: 29290,
    description: "Responsible AI use guidelines in higher education.",
    tableOfContents: ["Responsible AI use -- Guidelines"] });
  const row = { week: "Week 1", topic: "<p>Responsible AI use</p>", refs: "" };
  const judge = async ({ syllabusPrompt, systemPrompt }) => {
    const weekScope = /scheduled week's topic scope/.test(String(systemPrompt ?? ""));
    const payload = JSON.parse(syllabusPrompt);
    return { decisions: (payload.cases ?? []).map(item => ({ id: item.id,
      verdict: weekScope ? "supported" : "unsupported",
      sameInstructionalMeaning: weekScope, substantiveCoverage: weekScope,
      coverageRelation: weekScope ? "partial_component" : "none",
      reason: weekScope ? "Names the week's theme." : "Judge refuses this book.",
      ...(weekScope ? { quote: "Responsible AI use" } : {}) })) };
  };
  const { mapping } = await plan({ row, books: [termBook], requestedConcepts: ["Responsible AI use"], judge });
  assert.deepEqual(mapping.gaps.filter(gap => gap.unitId).map(gap => [gap.unitId, gap.status]), [["u1", "unsupported"]]);
  assert.equal(mapping.status, "partial");
  assert.ok(validateRowMapping(mapping).ok);
});

// U5 — an "add N" count shortfall is a CATALOG accounting gap. Verified web
// additions arrive via selectedWebSources and must not raise a false warning.
async function planCountGaps({ sources = [], books = [], requestedCount }) {
  const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
  const policy = citationPolicy({ ...defaultCitationRequest(), requestedCount, countMode: "add" }, []);
  const out = await planWeeklyCitations([webRow()], COLUMNS, {
    citationScope: "week", referenceText: "", courseSubject: COURSE,
    selectedBooks: books, priorityBookIds: books.map(book => book.id), exclusiveBooks: books.length > 0,
    selectedWebSources: sources, citationPolicy: policy,
    callModel: sources.length ? webJudge() : fakeJudge(),
  });
  return out?.summary?.policyGaps ?? [];
}

test("two verified web additions do not raise a requested_addition_count_unmet gap", async () => {
  const ai = verifiedWebSource("https://example.org/u5-pia", "Responsible AI use",
    "Responsible AI use guidelines in higher education.");
  const gad = verifiedWebSource("https://example.org/u5-gad", "GAD policy",
    "Gender and development policy guidelines.");
  const gaps = await planCountGaps({ sources: [ai, gad], requestedCount: 2 });
  assert.equal(gaps.includes("requested_addition_count_unmet"), false, JSON.stringify(gaps));
});

test("a book-only row with one of two requested additions keeps the count-unmet gap", async () => {
  const gaps = await planCountGaps({ books: [genericBook()], requestedCount: 2 });
  assert.ok(gaps.includes("requested_addition_count_unmet"), JSON.stringify(gaps));
});
