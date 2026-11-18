// Seeded fuzz case generator — exploratory round §48. TEST-ONLY.
// Produces randomized (syllabus x scope x books x instruction x language x mode) cases.
const fs = require("fs");
const path = require("path");

const SEED = 20261118; // FIXED — record in manifest for reproducibility
const OUT = "/tmp/opencode/fuzz/runs-fuzz";
fs.mkdirSync(OUT, { recursive: true });

// Deterministic PRNG (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r = rng(SEED);
const pick = (arr) => arr[Math.floor(r() * arr.length)];
const pickN = (arr, n) => {
  const c = [...arr];
  const out = [];
  while (out.length < n && c.length) out.push(c.splice(Math.floor(r() * c.length), 1)[0]);
  return out;
};

const SYLLABI = [
  { id: "cmweqphg30001u9seyysrzc3i", code: "IT101", name: "Introduction to Computing", lp: 1,
    topics: ["computer hardware", "operating systems", "data representation", "software basics", "network fundamentals"] },
  { id: "cmweqs6rl0002u9senxnps20m", code: "IT1211", name: "Networking 2", lp: 15,
    topics: ["routing protocols", "switching configuration", "wireless infrastructure", "network security controls", "Cisco IOS"] },
  { id: "cmwh9364l0000emsevbuas6vs", code: "ITA315", name: "Methods of Research in Computing", lp: 11,
    topics: ["research methodology", "data analysis", "survey design", "systematic investigation", "research ethics"] },
  { id: "cmwh96yj60001emsefioq8yya", code: "IT4113", name: "Capstone Project 2", lp: 10,
    topics: ["system implementation", "project documentation", "software testing", "capstone defense", "requirements analysis"] },
  { id: "cmwjqxjlz0002eusegqehxcgr", code: "ITEC312", name: "Computer Programming 1", lp: 13,
    topics: ["C++ programming", "object-oriented design", "data structures", "control structures", "pointers"] },
  { id: "cmwkp160n0008qwse55hqkmna", code: "CCCS101", name: "Introduction to Computing (BSCS)", lp: 10,
    topics: ["computing discipline", "computer architecture", "ACM curricular recommendations", "professional roles", "web technologies"] },
  { id: "cmwkp1n7r000aqwsex95gwfzr", code: "LIS3111", name: "Indexing and Abstracting", lp: 11,
    topics: ["indexing principles", "abstracting methods", "cataloging", "information retrieval", "metadata standards"] },
];

const AI_KEYS = ["learning_plan", "course_outcomes", "course_outline", "suggested_additional_references",
  "course_requirements", "grading_system", "course_description", "grading_computation",
  "alignment_assessment_tasks", "course_assessment_measures", "continuous_quality_improvement_measures"];
const LABELS = {
  learning_plan: "Learning Plan", course_outcomes: "Course Outcomes", course_outline: "Course Outline",
  suggested_additional_references: "Suggested Additional References", course_requirements: "Course Requirements",
  grading_system: "Grading System", course_description: "Course Description",
};
const NAMED = ["learning_plan", "course_outcomes", "course_outline", "suggested_additional_references", "course_requirements", "grading_system"];

const EN_VERBS = ["add", "use", "generate", "update", "rewrite", "remove"];
const FIL_VERBS = ["Idagdag", "Gamitin", "Gumawa", "I-update", "Isulat muli", "Tanggalin"];

const pool = JSON.parse(fs.readFileSync("/tmp/opencode/fuzz/catalog-pool.json", "utf8"));

function scopeFor(s, lang) {
  const n = 1 + Math.floor(r() * Math.min(s.lp, 12));
  let m = Math.min(s.lp, n + 1 + Math.floor(r() * 4));
  if (m <= n) m = n + 1;
  const key = pick(NAMED);
  const label = LABELS[key];
  switch (Math.floor(r() * 5)) {
    case 0: return { kind: "week", text: lang === "fil" ? `Week ${n}` : `Week ${n}`, keys: ["learning_plan"], week: n };
    case 1: return { kind: "weeks", text: `Weeks ${n}-${m}`, keys: ["learning_plan"], week: n, weekEnd: m };
    case 2: return { kind: "section", text: lang === "fil" ? `ang seksyong ${label}` : `the ${label} section`, keys: [key], key };
    case 3: return { kind: "learning_plan", text: lang === "fil" ? "ang learning plan" : "the learning plan", keys: ["learning_plan"] };
    default: return { kind: "whole", text: lang === "fil" ? "buong syllabus" : "the whole syllabus", keys: [] };
  }
}

function instructionFor(s, scope, lang, topics) {
  const vi = Math.floor(r() * EN_VERBS.length);
  const topic = pick(topics);
  if (lang === "fil") {
    const v = FIL_VERBS[vi];
    switch (vi) {
      case 0: return `Idagdag ang ${topic} sa ${scope.text}.`;
      case 1: return `Gamitin ang napiling aklat para sa ${scope.text} na may ${topic}.`;
      case 2: return `Gumawa ng nilalaman para sa ${topic} sa ${scope.text}.`;
      case 3: return `I-update ang ${scope.text} gamit ang ${topic}.`;
      case 4: return `Isulat muli ang ${scope.text} para sa ${topic}.`;
      default: return `Tanggalin ang mga sanggunian sa ${scope.text}.`;
    }
  }
  const v = EN_VERBS[vi];
  switch (vi) {
    case 0: return `Add ${topic} readings to ${scope.text}.`;
    case 1: return `Use the selected books for ${scope.text}, emphasizing ${topic}.`;
    case 2: return `Generate ${topic} content for ${scope.text}.`;
    case 3: return `Update ${scope.text} with ${topic}.`;
    case 4: return `Rewrite ${scope.text} to cover ${topic}.`;
    default: return `Remove the references from ${scope.text}.`;
  }
}

const cases = [];
const N = 16;
for (let i = 0; i < N; i++) {
  // Guarantee all 7 syllabi appear; remaining slots random.
  const s = i < 7 ? SYLLABI[i] : pick(SYLLABI);
  const lang = r() < 0.25 ? "fil" : "en";
  const scope = scopeFor(s, lang);
  const topics = pickN(s.topics, 1 + (r() < 0.35 ? 1 : 0));
  const instruction = instructionFor(s, scope, lang, topics);

  // Book subset: [] | 1 | 2 | 3 | 5; half of book-bearing cases draw from
  // the syllabus's own subject pool, half from the global random catalog.
  const count = pick([0, 1, 2, 2, 3, 5]);
  const source = r() < 0.5 ? "subject" : "global";
  const candidates = source === "subject" ? (pool.subject[s.id].length ? pool.subject[s.id] : pool.global) : pool.global;
  const books = count ? pickN(candidates, Math.min(count, candidates.length)) : [];
  const exclusiveBooks = r() < 0.5;
  const mode = r() < 0.56 ? "full" : "segment";
  const includeKeys = mode === "segment" ? pickN(AI_KEYS, 1 + Math.floor(r() * 3)) : null;

  const short = `${scope.kind}-${lang}`;
  const tag = `${String(i + 1).padStart(2, "0")}-${s.code}-${short}`;
  cases.push({
    idx: i + 1, tag, syllabusId: s.id, syllabusCode: s.code, syllabusName: s.name,
    language: lang, scope: scope.kind, scopeText: scope.text, topicHints: topics,
    bookSource: source, selectedBookIds: books.map(b => b.id),
    selectedBooks: books.map(b => ({ id: b.id, title: b.title, publishYear: b.publishYear, sourceTags: b.sourceTags })),
    exclusiveBooks, mode, includeKeys,
    instruction,
  });
}

const dist = (key) => cases.reduce((a, c) => { const k = JSON.stringify(key(c)); a[k] = (a[k] || 0) + 1; return a; }, {});
const manifest = {
  round: "exploratory-fuzz §48", seed: SEED, prng: "mulberry32", generatedAt: new Date().toISOString(),
  caseCount: cases.length,
  distribution: {
    syllabi: dist(c => c.syllabusCode),
    scope: dist(c => c.scope),
    bookCount: dist(c => c.selectedBookIds.length),
    bookSource: dist(c => c.bookSource),
    exclusiveBooks: dist(c => c.exclusiveBooks),
    mode: dist(c => c.mode),
    language: dist(c => c.language),
  },
  cases,
};
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log("SEED", SEED, "cases", N);
console.log(JSON.stringify(manifest.distribution, null, 2));
console.log(cases.map(c => `${c.idx} ${c.tag} | ${c.instruction} | books=${c.selectedBookIds.length}(${c.bookSource}) excl=${c.exclusiveBooks} mode=${c.mode}${c.includeKeys ? "[" + c.includeKeys.join(",") + "]" : ""}`).join("\n"));
