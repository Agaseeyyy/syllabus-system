"use strict";
// READ-ONLY. Drives the REAL planWeeklyCitations with the real Week 6-7 row,
// the real book (from DB), and a STUB model that returns exactly the replay
// verdicts: supported/partial_component for any catalog_title case, unsupported
// for everything else. If the real planner never sends catalog_title to the
// stub, it cannot produce a supported citation -> deterministic 0.
process.env.REFERENCE_WEEK_GAP_DISCOVERY = "false";
const { planWeeklyCitations } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/references/topic-citation-planner.js");

const book = {
  id: "cmu1m3l4n05akf18klfmhrm7n",
  title: "Evaluating research",
  subtitle: "methodology for people who need to read research",
  description: "Previous edition: published as by Francis C. Dane, 2011.",
  sourceTags: ["CSPC_LIBRARY"],
  publishYear: 2023,
  authors: [{ name: "Francis C. Dane" }],
  isbn10: null, isbn13: null, sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29283"],
  rawData: { tableOfContents: ["Introduction -- The scientific approach -- Reading and research report -- Accessing research -- Sampling -- Measurement -- Experimental research -- Nonexperimental research -- Survey research -- Qualitative research -- Conceptual overview of statistical analyses."] },
};
const chunks = [{ id: "fda77d19-f86c-4854-a1cb-f56a31b993ac", content: "Previous edition: published as by Francis C. Dane, 2011.", sourceUrl: "", pageIdentity: "" }];

const row = {
  _rowId: "98946f62-b790-4a31-8927-3772ede2e44d",
  time_frame: "Weeks 6-7",
  references: "",
  content_area: "<p><strong>Stakeholder Needs Assessment and Evaluation of Scholarly Works</strong></p><ul><li>Needs assessment techniques and instruments</li><li>Translating user needs into requirements and evaluation criteria</li><li>Evaluating and assessing published scholarly works in computing</li><li>Critical appraisal of research quality and relevance</li></ul>",
};
const courseSubject = { title: "Methods of Research in Computing", code: "ITA 315", description: "This course introduces procedures and techniques on evaluation and assessment of published scholarly works in the field of computing." };

let judgeCalls = 0;
const seenBases = [];
const callModel = async ({ syllabusPrompt }) => {
  judgeCalls++;
  const payload = JSON.parse(syllabusPrompt);
  for (const c of payload.cases ?? []) seenBases.push(c.evidenceBasis);
  const decisions = (payload.cases ?? []).map(c => {
    if (c.evidenceBasis === "catalog_title") {
      return { id: c.id, verdict: "supported", sameInstructionalMeaning: true, substantiveCoverage: true,
        coverageRelation: "partial_component", reason: "Title explicitly names evaluating research", quote: c.evidence };
    }
    return { id: c.id, verdict: "unsupported", sameInstructionalMeaning: false, substantiveCoverage: false,
      coverageRelation: "none", reason: "No coverage of the week scope", quote: c.evidence.slice(0, 20) };
  });
  return { decisions };
};

(async () => {
  // selectedBooks path -> discovery bypassed; chunks supplied directly.
  const out = await planWeeklyCitations([row], { topicField: "content_area", referencesField: "references" }, {
    citationScope: "week",
    selectedBooks: [book],
    priorityBookIds: [book.id],
    exclusiveBooks: true,
    referenceText: "",
    courseSubject,
    callModel,
    onEvent: (type, msg) => console.log(`EVENT ${type}: ${String(msg).slice(0, 220)}`),
  });
  console.log("\nJUDGE CALLS:", judgeCalls);
  console.log("EVIDENCE BASES ACTUALLY SENT TO JUDGE:", JSON.stringify(seenBases));
  console.log("MAPPINGS:", JSON.stringify(out?.mappings?.map(m => ({ status: m.status, sources: m.sources?.map(s => s.bookId), gaps: m.gaps })), null, 2));
  console.log("SUMMARY:", JSON.stringify({ complete: out?.summary?.complete, partial: out?.summary?.partial, unsupported: out?.summary?.unsupported, gaps: out?.summary?.gaps }));
})().catch(e => { console.error("PLANNER ERROR", e); process.exitCode = 1; });
