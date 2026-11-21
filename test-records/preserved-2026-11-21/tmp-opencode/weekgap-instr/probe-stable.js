"use strict";
// §68 golden probe: deterministic, offline, flag-on rejectAll run.
// Prints `stable(outcome)` so HEAD and instrumented trees can be diffed byte-for-byte.
const Module = require("node:module");
const ROOT = process.argv[2];
const R = p => require(`${ROOT}/backend/${p}`);
const ROWS = () => [
  { week: "Week 1", topic: "<p>Course Orientation</p><ul><li>VMGO and institutional policies</li></ul>", refs: "" },
  { week: "Week 8", topic: "<p>Professional Standards, Ethics, and Societal Impact</p><ul><li>Professional codes of conduct and computing standards</li><li>Intellectual property, privacy, and responsible data use</li></ul>", refs: "" },
  { week: "Week 10", topic: "<p>CARE WEEK</p><ul><li>Consultation</li></ul>", careWeek: true, refs: "" },
  { week: "Week 20", topic: "<p>Underwater basket weaving of medieval manuscripts</p>", refs: "" },
];
const COLUMNS = { weekField: "week", topicField: "topic", referencesField: "refs", careWeekField: "careWeek" };
const COURSE = { title: "Introduction to Computing", code: "IT-101", description: "Foundations of computing." };
const PATH_STATUSES = { title: "completed", vector: "completed", description: "completed", contents: "completed", subjects: "completed", chunks: "completed" };
const POLICY = R("src/modules/ai/references/citation-policy").citationPolicy(R("src/modules/ai/references/citation-policy").defaultCitationRequest(), []);
const WEEK8_PHRASE = "Professional Standards, Ethics, and Societal Impact; Professional codes of conduct and computing standards; Intellectual property, privacy, and responsible data use";
function book(id, title, toc) {
  return { id, title, subtitle: null, description: "", publishYear: 2022, publisher: "Academic Press", isbn10: null, isbn13: null,
    sourceTags: ["CSPC_LIBRARY"], sourceUrls: [`https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`],
    rawData: { tableOfContents: toc }, authors: [{ name: "Credited Author" }] };
}
const GENERIC = book("b_generic", "Introduction to computing", ["Computer components and basic computing concepts"]);
const ETHICS3 = [
  book("b_ethics1", "Ethics in information technology", ["An overview of ethics -- Computer and Internet crime -- Intellectual property -- Ethics of IT"]),
  book("b_ethics2", "Information and computer ethics", ["Introduction to information ethics and normative theories of computer ethics"]),
  book("b_ethics3", "Computing ethics and professional responsibility", ["Ethics, professional standards, intellectual property, privacy and responsible data use in computing"]),
];
function storeWith(books) {
  const store = R("src/modules/ai/references/catalog-evidence-store").createCatalogEvidenceStore();
  store.retain({ query: "draft", contextQuery: `${COURSE.title}. draft`, courseSubject: COURSE, citationPolicy: POLICY,
    sourceTags: R("src/modules/ai/references/constants").CATALOG_SOURCE_TAGS, yearFloor: null,
    result: { candidates: books, chunksByBookId: new Map(), status: { ...PATH_STATUSES } } });
  return store;
}
const modelDecision = cases => cases.map(item => ({ id: item.id, verdict: "unsupported",
  quote: String(item.evidence ?? "").slice(0, 60), sameInstructionalMeaning: false, substantiveCoverage: false,
  coverageRelation: "none", reason: "The excerpt does not teach the required subject." }));

(async () => {
  process.env.REFERENCE_WEEK_GAP_DISCOVERY = "true";
  const plannerPath = require.resolve(`${ROOT}/backend/src/modules/ai/references/topic-citation-planner`);
  const originalLoad = Module._load;
  Module._load = function (request, parent, ...args) {
    if (parent?.filename === plannerPath && request === "../../book-lookup") {
      return {
        classifyProvenance: R("src/modules/book-lookup/utils/evidence-provenance").classifyProvenance,
        discoverCandidates: async query => ({ candidates: query === WEEK8_PHRASE ? ETHICS3 : [], chunksByBookId: new Map(), status: { ...PATH_STATUSES } }),
        findBooksByVectorSimilarity: async () => [],
      };
    }
    if (parent?.filename === plannerPath && request === "../../../shared/lib/db") {
      return { prisma: { book: { findMany: async ({ where }) => (where?.id?.in ?? []).map(id => ({ id, authors: [] })) } } };
    }
    return originalLoad.call(this, request, parent, ...args);
  };
  let planner;
  try {
    delete require.cache[plannerPath];
    ({ planWeeklyCitations: planner } = R("src/modules/ai/references/topic-citation-planner"));
  } finally { Module._load = originalLoad; }
  const rows = ROWS();
  const { buildTopicRequirements } = R("src/modules/ai/references/plan-topics");
  const requirements = buildTopicRequirements(rows, COLUMNS);
  const declared = new Set(); const proposedBindings = new Map();
  for (const requirement of requirements) for (const topic of requirement.topics) { declared.add(topic.annotationKey); proposedBindings.set(topic.annotationKey, [GENERIC]); }
  const { createCitationAssessmentRun } = R("src/modules/ai/references/citation-assessment-run");
  const assessmentRun = createCitationAssessmentRun({});
  const outcome = await planner(rows, COLUMNS, {
    requirements, referenceText: "", sourceMembership: "weekly", allowBibliographyAdditions: true,
    citationPolicy: POLICY, courseSubject: COURSE, catalogEvidence: storeWith([GENERIC]),
    assessmentRun, decisionCache: assessmentRun.decisionCache,
    callModel: async options => ({ decisions: modelDecision(JSON.parse(options.syllabusPrompt).cases ?? []) }),
    catalogAssisted: true, proposedBindings, declaredBindings: declared, annotationTransport: "ok", citationScope: "week",
  });
  const stable = JSON.stringify({
    mappings: outcome.mappings.map(m => ({ ...m, rowId: undefined })),
    referenceText: outcome.referenceText, additions: outcome.additions, removals: outcome.removals,
    selectedBooks: outcome.selectedBooks?.map(b => b.id),
    summary: { ...outcome.summary, searchStats: undefined, weekGapDiscovery: undefined, assessmentBudget: undefined },
  });
  process.stdout.write(stable + "\n");
})().catch(err => { console.error(err); process.exit(1); });
