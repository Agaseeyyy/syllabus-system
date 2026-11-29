"use strict";

// §74 — subtopic-aware catalog_title admission for week scope.
//
// These run the REAL planner with a stub model and a stubbed database handle.
// They pin the exact admission boundary: a compound week may admit a title that
// explicitly names ONE substantive subtopic unit (the heading/bullet lines that
// `weekRequirement` joins), while the judge still assesses the whole compound
// scope. Component scope and single-unit weeks keep the exact-phrase rule.

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// No database connection at module load or during loadAuthors.
const originalLoad = Module._load;
Module._load = function (request, parent, ...args) {
  if (request.endsWith("shared/lib/db")) return { prisma: { book: { findMany: async () => [] } } };
  return originalLoad.call(this, request, parent, ...args);
};
const { planWeeklyCitations, selectExcerptRecords } = require("../src/modules/ai/references/topic-citation-planner");
Module._load = originalLoad;
const { buildUnsupportedSelectionQuestion, mergeUnsupportedSelectionQuestions } = require("../src/modules/ai/generation/reference-postprocess");
const { fromRecord } = require("../src/modules/ai/generation/proposal-service");
const { extractRequestedConcepts } = require("../src/modules/ai/generation/requested-concepts");

const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs" };
const COURSE = { title: "Methods of Research in Computing", code: "ITA 315",
  description: "Procedures and techniques on evaluation and assessment of published scholarly works in computing." };

const COMPOUND_HTML = "<p><strong>Stakeholder Needs Assessment and Evaluation of Scholarly Works</strong></p><ul>" +
  "<li>Needs assessment techniques and instruments</li>" +
  "<li>Translating user needs into requirements and evaluation criteria</li>" +
  "<li>Evaluating and assessing published scholarly works in computing</li>" +
  "<li>Critical appraisal of research quality and relevance</li></ul>";
const compoundRow = () => ({ week: "Weeks 6-7", topic: COMPOUND_HTML, refs: "" });

function book(id, title, overrides = {}) {
  return { id, title, subtitle: overrides.subtitle ?? null,
    description: overrides.description ?? "A study of research practices and their evaluation.",
    publishYear: 2023, publisher: "SAGE", isbn10: null, isbn13: null,
    sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${overrides.biblio ?? 29283}`],
    rawData: { tableOfContents: overrides.tableOfContents ?? ["Introduction -- Research design -- Critical appraisal."] },
    authors: [{ name: "Dane, Francis C." }] };
}

// Stub judge: partial_component is accepted for a compound week on a title whose
// evidence explicitly names one substantive subtopic; every other case refuses.
async function plan({ row, books, scope = "week", relation = "partial_component", onCase = null, requestedConcepts = null }) {
  const seenBases = [];
  const seenCases = [];
  const callModel = async ({ syllabusPrompt }) => {
    const payload = JSON.parse(syllabusPrompt);
    return { decisions: (payload.cases ?? []).map(item => {
      seenBases.push(item.evidenceBasis);
      seenCases.push({ basis: item.evidenceBasis, topic: item.topic, evidence: item.evidence });
      onCase?.(item);
      // A v6 required-unit check is component scope on an authored line (the
      // week-scope call always carries the compound `; ` scope). This fake
      // judge refuses every unit: the test below pins the named-gap contract.
      if (requestedConcepts && !String(item.topic ?? "").includes(";")) {
        return { id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
          coverageRelation: "none", reason: "The generic source does not establish this requested unit." };
      }
      if (item.evidenceBasis === "catalog_title") {
        return { id: item.id, verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
          coverageRelation: relation, reason: "Title explicitly names one substantive part of the week scope.",
          quote: item.evidence };
      }
      return { id: item.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
        coverageRelation: "none", reason: "No substantive treatment of the week scope.", quote: item.evidence.slice(0, 20) };
    }) };
  };
  const out = await planWeeklyCitations([row], COLUMNS, { citationScope: scope, selectedBooks: books,
    priorityBookIds: books.map(item => item.id), exclusiveBooks: true, referenceText: "", courseSubject: COURSE, callModel,
    ...(requestedConcepts ? { requestedConcepts } : {}) });
  return { out, seenBases, seenCases, mapping: out?.mappings?.[0] };
}

const gateReasons = out => (out?.gateDiagnostics ?? []).map(entry => `${entry.basis}:${entry.reason}`);

// §75/§76 — the judge basis selector is pure, so both caps are pinned here.
// Records mirror the real relevance ranking: non-title basis-rank 2 first,
// title rank 1 last. The title explicitly names two substantive units of the
// compound week. The ToC names an authored subtopic verbatim; the description
// window does not (the §76 rule must still prefer the ToC on this bundle).
const wkRecord = (id, basis, text) => ({ evidenceId: id, sourceId: "b1", basis, contentHash: `h_${id}`, text, locator: id });
const wkTitle = wkRecord("t_b1", "catalog_title", "Evaluating research: methodology for people who need to read research");
const wkToc = wkRecord("c_b1_0", "catalog_contents", "Needs assessment techniques and instruments -- Reading and research report -- Sampling -- Measurement");
const wkDesc = wkRecord("d_b1_0", "catalog_description", "A study of research practices and their evaluation.");
const SUMMARY_QUOTE = "Case Studies in Needs Assessment offers insights about the practice of needs assessment in dynamic, real-world organizations and communities.";
const wkItem = () => ({
  component: { phrase: "Stakeholder Needs Assessment and Evaluation of Scholarly Works; Needs assessment techniques and instruments; Evaluating and assessing published scholarly works in computing; Critical appraisal of research quality and relevance" },
  topic: { text: "Stakeholder Needs Assessment and Evaluation of Scholarly Works", subtopicPhrases: [
    "Stakeholder Needs Assessment and Evaluation of Scholarly Works",
    "Needs assessment techniques and instruments",
    "Evaluating and assessing published scholarly works in computing",
    "Critical appraisal of research quality and relevance",
  ] },
});

test("selected books judge the admitted title ALONGSIDE the ToC when the ToC names a subtopic", () => {
  const bundle = { evidence: [wkToc, wkDesc, wkTitle] };
  const picked = selectExcerptRecords(bundle, 2, wkItem(), true);
  assert.deepEqual(picked.map(record => record.basis), ["catalog_title", "catalog_contents"]);
  assert.equal(picked[0], wkTitle, "title is the same record object, placed first");
  assert.equal(picked[1], wkToc, "the ToC entry explicitly names an authored subtopic");
  assert.equal(picked[0].text, wkTitle.text, "title still judged on its own verbatim span");
  assert.equal(picked[1].text, wkToc.text, "ToC still judged on its own verbatim span");
  assert.equal(new Set(picked.map(record => record.evidenceId)).size, 2, "no duplicate title");
  assert.deepEqual(bundle.evidence.map(record => record.evidenceId), ["c_b1_0", "d_b1_0", "t_b1"], "bundle order/fingerprints untouched");
});

test("§76: a description naming a subtopic wins over a ToC that does not, even when the ToC basis ranks first", () => {
  // The real §76 gap: a bare MARC 505 chapter list versus the MARC 520 summary.
  const bareToc = wkRecord("c_b1_1", "catalog_contents", "Introduction -- Case studies of community orchestras -- Online core courses");
  const summary = wkRecord("d_b1_1", "catalog_description", `${SUMMARY_QUOTE} Each case examines the implementation of needs assessment in a specific situation.`);
  const bundle = { evidence: [bareToc, summary, wkTitle] };
  const picked = selectExcerptRecords(bundle, 2, wkItem(), true);
  assert.deepEqual(picked.map(record => record.basis), ["catalog_title", "catalog_description"]);
  assert.equal(picked[1], summary, "the prose window that names the authored subtopic reaches the judge");
  assert.ok(picked[1].text.includes(SUMMARY_QUOTE), "the verbatim 520 summary is actually selected");
  assert.equal(picked[1].text, summary.text, "summary still judged on its own verbatim span");
  assert.deepEqual(bundle.evidence.map(record => record.evidenceId), ["c_b1_1", "d_b1_1", "t_b1"], "bundle untouched");
});

test("§76: a verbatim subtopic phrase in the description also wins over a non-naming ToC", () => {
  const bareToc = wkRecord("c_b1_2", "catalog_contents", "Introduction -- Sampling -- Measurement");
  const named = wkRecord("d_b1_2", "catalog_description", "This book covers needs assessment techniques and instruments.");
  const picked = selectExcerptRecords({ evidence: [bareToc, named, wkTitle] }, 2, wkItem(), true);
  assert.deepEqual(picked.map(record => record.basis), ["catalog_title", "catalog_description"]);
  assert.equal(picked[1], named);
});

test("§76: when both or neither qualify, the catalog_contents preference and BASIS_RANK tie-break are preserved", () => {
  const bothName = wkRecord("c_b1_3", "catalog_contents", "Coverage: needs assessment techniques and instruments.");
  const bothNameDesc = wkRecord("d_b1_3", "catalog_description", "Coverage: needs assessment techniques and instruments.");
  assert.equal(selectExcerptRecords({ evidence: [bothNameDesc, bothName, wkTitle] }, 2, wkItem(), true)[1], bothName,
    "both qualify -> ToC preference");
  const neitherToc = wkRecord("c_b1_4", "catalog_contents", "Introduction -- Sampling -- Measurement");
  const neitherDesc = wkRecord("d_b1_4", "catalog_description", "A study of research practices and their evaluation.");
  assert.equal(selectExcerptRecords({ evidence: [neitherDesc, neitherToc, wkTitle] }, 2, wkItem(), true)[1], neitherToc,
    "neither qualifies -> ToC preference");
});

test("with no admissible ToC the title is paired with the description window", () => {
  const picked = selectExcerptRecords({ evidence: [wkDesc, wkTitle] }, 2, wkItem(), true);
  assert.deepEqual(picked.map(record => record.basis), ["catalog_title", "catalog_description"]);
  assert.equal(picked[0], wkTitle);
  assert.equal(picked[1], wkDesc);
});

test("limit 1 (discovery/default) stays title-only", () => {
  const picked = selectExcerptRecords({ evidence: [wkToc, wkDesc, wkTitle] }, 1, wkItem(), true);
  assert.deepEqual(picked, [wkTitle]);
});

test("excerpt order/dedup is stable for title-first, unadmitted, and non-week cases", () => {
  assert.deepEqual(selectExcerptRecords({ evidence: [wkTitle, wkToc, wkDesc] }, 2, wkItem(), true).map(r => r.evidenceId), ["t_b1", "c_b1_0"]);
  const noTitle = { evidence: [wkToc, wkDesc] };
  assert.deepEqual(selectExcerptRecords(noTitle, 2, wkItem(), true), [wkToc, wkDesc], "no admitted title keeps the legacy slice");
  assert.deepEqual(selectExcerptRecords({ evidence: [wkToc, wkDesc, wkTitle] }, 2, wkItem(), false), [wkToc, wkDesc], "component scope unchanged");
  assert.deepEqual(selectExcerptRecords({ evidence: [wkToc, wkDesc, wkTitle] }, 2,
    { ...wkItem(), topic: { text: "x", subtopicPhrases: [] } }, true), [wkToc, wkDesc], "single-unit week unchanged");
});

test("a refusing judge sees title + ToC as separate bases; related_only stays unsupported", async () => {
  const target = book("title-match", "Evaluating research: methodology for people who need to read research");
  const seenCases = [];
  const callModel = async ({ syllabusPrompt }) => {
    const payload = JSON.parse(syllabusPrompt);
    for (const c of payload.cases ?? []) seenCases.push({ basis: c.evidenceBasis, evidence: c.evidence });
    return { decisions: (payload.cases ?? []).map(c => ({ id: c.id, verdict: "unsupported",
      sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "related_only",
      reason: "Adjacent material only." })) };
  };
  const out = await planWeeklyCitations([compoundRow()], COLUMNS, { citationScope: "week", selectedBooks: [target],
    priorityBookIds: [target.id], exclusiveBooks: true, referenceText: "", courseSubject: COURSE, callModel });
  assert.deepEqual(seenCases.map(c => c.basis), ["catalog_title", "catalog_contents"]);
  assert.match(seenCases[0].evidence, /^Evaluating research/, "title judged on its own span");
  assert.match(seenCases[1].evidence, /Research design/, "ToC judged alongside it");
  assert.deepEqual(out.mappings[0].sources, []);
  assert.equal(out.mappings[0].gaps[0].reason, "no_supported_evidence");
});

test("compound week + title naming one substantive subtopic reaches the judge and partial_component is accepted", async () => {
  const target = book("title-match", "Evaluating research: methodology for people who need to read research");
  const { seenBases, seenCases, mapping } = await plan({ row: compoundRow(), books: [target] });
  assert.ok(seenBases.includes("catalog_title"), `catalog_title never reached the judge: ${JSON.stringify(seenBases)}`);
  const titleCase = seenCases.find(item => item.basis === "catalog_title");
  assert.match(titleCase.topic, /Stakeholder Needs Assessment and Evaluation of Scholarly Works; Needs assessment techniques/, "assessed unit stays the compound scope");
  assert.deepEqual(mapping.sources.map(source => source.bookId), [target.id]);
  assert.deepEqual(mapping.assignments.map(edge => edge.basis), ["catalog_title"]);
  assert.equal(mapping.status, "complete", "week scope accepts a substantive partial_component verdict");
  assert.deepEqual(mapping.gaps, []);
});

// CITATION-GAP.md v6 — an explicitly requested topic that no supported source
// establishes is a NAMED gap and the row is `partial`. The generic source
// stays assigned and the citation cell is unchanged; only the dishonest
// `complete` label is gone.
test("CITATION-GAP v6: requested GAD/AI units are independently judged and become named gaps", async () => {
  const gadAiRow = {
    week: "Week 1",
    topic: "<p><strong>Course Orientation and Foundations of Research in Computing</strong></p><ul>" +
      "<li>Gender and Development (GAD) policy and gender-responsive research practice</li>" +
      "<li>Responsible use of AI in research and academic writing</li>" +
      "<li>Purpose and products of research in computing</li>" +
      "<li>Overview of the research process and its phases</li></ul>",
    refs: "",
  };
  const generic = book("oates", "Researching information systems and computing", {
    tableOfContents: ["The purpose and products of research -- Overview of the research process"],
  });
  const requestedConcepts = extractRequestedConcepts(
    "Emphasize GAD (Gender and Development) policy and responsible use of AI in research and academic writing.");
  const { seenCases, mapping } = await plan({ row: gadAiRow, books: [generic], requestedConcepts });
  assert.ok(seenCases.some(item => item.basis === "catalog_title"),
    `the generic source never reached the judge: ${JSON.stringify(seenCases.map(item => item.basis))}`);
  assert.match(mapping.topicText, /Gender and Development \(GAD\) policy/);
  assert.match(mapping.topicText, /Responsible use of AI/);
  assert.ok(mapping.assignments.length > 0, "the generic source is assigned to the whole compound");
  assert.ok(mapping.assignments.every(edge => !/GAD|gender|responsible use of AI|artificial intelligence/i.test(edge.quote ?? "")),
    "no accepted quote names the requested policy topics");
  assert.equal(mapping.status, "partial");
  assert.deepEqual(mapping.gaps.filter(gap => gap.unitId).map(gap => [gap.unitId, gap.reason, gap.status]), [
    ["u1", "requested_topic_uncited", "unsupported"],
    ["u2", "requested_topic_uncited", "unsupported"],
  ]);
});

test("§76: the real planner sends the 520 summary to the judge, not the bare ToC", async () => {
  const target = book("cmu1poagp0c6lf18kcsys135p", "Case studies in needs assessment", {
    description: `${SUMMARY_QUOTE} Each case examines the implementation of needs assessment in a specific situation.`,
    tableOfContents: ["Introduction -- Needs assessment case studies -- Online core courses"],
  });
  const seen = [];
  const callModel = async ({ syllabusPrompt }) => {
    const payload = JSON.parse(syllabusPrompt);
    for (const entry of payload.cases ?? []) seen.push({ basis: entry.evidenceBasis, evidence: entry.evidence });
    return { decisions: (payload.cases ?? []).map(entry => entry.evidence.includes(SUMMARY_QUOTE)
      ? { id: entry.id, verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
        coverageRelation: "partial_component", reason: "Names needs assessment practice.", quote: SUMMARY_QUOTE }
      : { id: entry.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
        coverageRelation: "none", reason: "No substantive treatment." }) };
  };
  const out = await planWeeklyCitations([compoundRow()], COLUMNS, { citationScope: "week", selectedBooks: [target],
    priorityBookIds: [target.id], exclusiveBooks: true, referenceText: "", courseSubject: COURSE, callModel });
  assert.ok(seen.some(entry => entry.basis === "catalog_description" && entry.evidence.includes(SUMMARY_QUOTE)),
    `the verbatim 520 summary never reached the judge: ${JSON.stringify(seen.map(entry => entry.basis))}`);
  assert.ok(!seen.some(entry => /Needs assessment case studies/.test(entry.evidence)),
    "the bare ToC list is not the selected second slot");
  assert.deepEqual(out.mappings[0].sources.map(source => source.bookId), [target.id]);
});

test("an unrelated title is still refused with title_not_explicit before the judge", async () => {
  const unrelated = book("unrelated", "Astrophysics of distant galaxies", { description: "Research notes on stellar spectra." });
  const { seenBases, mapping, out } = await plan({ row: compoundRow(), books: [unrelated] });
  assert.equal(seenBases.includes("catalog_title"), false, "an unrelated title must never reach the judge");
  assert.deepEqual(mapping.sources, []);
  assert.equal(mapping.gaps[0].reason, "no_supported_evidence");
  assert.ok(gateReasons(out).includes("catalog_title:title_not_explicit"), JSON.stringify(out.summary.gateDiagnostics));
});

test("a single substantive token in the title is not an admission", async () => {
  const generic = book("generic", "Research", { description: "Research practices in organizations." });
  const { seenBases, out } = await plan({ row: compoundRow(), books: [generic] });
  assert.equal(seenBases.includes("catalog_title"), false);
  assert.ok(gateReasons(out).includes("catalog_title:title_not_explicit"), JSON.stringify(out.summary.gateDiagnostics));
});

test("a single-component week keeps the exact-phrase rule (no subtopic admission)", async () => {
  const row = { week: "Weeks 6-7", topic: "Evaluating research", refs: "" };
  const partial = book("partial", "Research methods", { description: "Evaluating research in practice." });
  const refused = await plan({ row, books: [partial], relation: "full_component" });
  assert.equal(refused.seenBases.includes("catalog_title"), false, "token overlap must not admit a title for one component");
  assert.deepEqual(refused.mapping.sources, []);
  assert.ok(gateReasons(refused.out).includes("catalog_title:title_not_explicit"));

  const exact = book("exact", "Evaluating research", { description: "Evaluating research in practice." });
  const accepted = await plan({ row, books: [exact], relation: "full_component" });
  assert.ok(accepted.seenBases.includes("catalog_title"), "an exact title is still judged");
  assert.deepEqual(accepted.mapping.sources.map(source => source.bookId), ["exact"]);
});

test("component scope still refuses partial_component, even for an exact title", async () => {
  const exact = book("component-exact", "Evaluating research", { description: "Evaluating research in practice." });
  const { seenBases, mapping } = await plan({ row: { week: "Weeks 6-7", topic: "Evaluating research", refs: "" },
    books: [exact], scope: "component", relation: "partial_component" });
  assert.ok(seenBases.includes("catalog_title"), "the title is judged, not pre-refused");
  assert.deepEqual(mapping.sources, [], "component scope still requires full_component");
  assert.ok(mapping.gaps.some(gap => gap.reason === "no_supported_evidence"));
});

test("deterministic topic_term_absent is also persisted as a gate diagnostic", async () => {
  const offTopic = book("off-topic", "Astrophysics of distant galaxies",
    { description: "Stellar spectra of distant galaxies.", tableOfContents: ["Stellar spectra."] });
  const { out } = await plan({ row: compoundRow(), books: [offTopic] });
  assert.ok(gateReasons(out).includes("catalog_description:topic_term_absent"), JSON.stringify(out.summary.gateDiagnostics));
  assert.ok(gateReasons(out).includes("catalog_contents:topic_term_absent"));
});

test("gate diagnostics survive the zero-match question, its merge, and reload", () => {
  const diagnostics = [
    { bookId: "b1", basis: "catalog_title", reason: "title_not_explicit" },
    { bookId: "b1", basis: "catalog_description", reason: "topic_term_absent" },
  ];
  const b1 = book("b1", "Evaluating research");
  const question = buildUnsupportedSelectionQuestion({ requestedBooks: [b1], sources: [], requestedLines: ["Dane 2023."], gateDiagnostics: diagnostics });
  assert.deepEqual(question.gateDiagnostics, diagnostics);
  const without = buildUnsupportedSelectionQuestion({ requestedBooks: [b1], sources: [], requestedLines: ["Dane 2023."] });
  assert.equal(Object.hasOwn(without, "gateDiagnostics"), false, "no diagnostics stays byte-identical");
  const other = buildUnsupportedSelectionQuestion({ requestedBooks: [book("b2", "Other")], sources: [], gateDiagnostics: [
    { bookId: "b2", basis: "catalog_title", reason: "title_not_explicit" },
    diagnostics[0], // duplicate across rows collapses
  ] });
  const merged = mergeUnsupportedSelectionQuestions([question, other]);
  assert.deepEqual(merged.gateDiagnostics, [diagnostics[0], diagnostics[1], { bookId: "b2", basis: "catalog_title", reason: "title_not_explicit" }]);
  const reloaded = fromRecord({ groups: [{ metadata: { clarification: { ...question, resolved: false } } }] });
  assert.deepEqual(reloaded.clarification.gateDiagnostics, diagnostics, "the next failure is visible without a replay");
});
