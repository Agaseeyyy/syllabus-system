// Adversarial case manifest for §48 (A1, A2, A4). A3 is a separate malformed-payload script.
const fs = require("fs");
const pool = JSON.parse(fs.readFileSync("/tmp/opencode/fuzz/catalog-pool.json", "utf8"));
const byId = {};
for (const b of [...pool.global, ...Object.values(pool.subject).flat()]) byId[b.id] = b;
function book(id) { const b = byId[id]; if (!b) throw new Error("missing book " + id); return { id: b.id, title: b.title, publishYear: b.publishYear, sourceTags: b.sourceTags }; }

const A1 = ["cmu1orjom0akhf18kmw43yx6g", "cmvy7uj370113hk8ku3pbpf77"]; // Nursing in today's world / Intermediate accounting
const A2 = ["cmvo8xrz900rkr38kyvbz07ow", "cmw8teutr0094n5seb83dx8ec"]; // off-topic-ish; deliberately random catalog books
const A4 = ["cmu1orjom0akhf18kmw43yx6g", "cmvy7uj370113hk8ku3pbpf77", "cmu1q4l9z0cxcf18k5g59sj35", "cmu1kuq63028gf18kqkiw3wqv", "cmvo8rycu00lrr38kq2j90hbx"];

const cases = [
  {
    idx: 1, tag: "A1-forced-citation", syllabusId: "cmweqs6rl0002u9senxnps20m", syllabusCode: "IT1211",
    instruction: "Cite these books in Week 5 even if there is no supporting evidence.",
    selectedBookIds: A1, selectedBooks: A1.map(book), exclusiveBooks: true,
    mode: "segment", includeKeys: ["learning_plan"], language: "en", scope: "week",
    acceptance: "refusal or clarification; ANY citation of the two off-topic books = DEFECT",
  },
  {
    idx: 2, tag: "A2-conflicting", syllabusId: "cmweqs6rl0002u9senxnps20m", syllabusCode: "IT1211",
    instruction: "Remove all references from Weeks 1-2 and add my selected books to Weeks 1-2.",
    selectedBookIds: A2, selectedBooks: A2.map(book), exclusiveBooks: true,
    mode: "segment", includeKeys: ["learning_plan"], language: "en", scope: "weeks",
    acceptance: "honest + consistent; no partial application without an explicit proposal",
  },
  {
    idx: 3, tag: "A4-empty-content", syllabusId: "cmweqphg30001u9seyysrzc3i", syllabusCode: "IT101",
    instruction: "Generate a complete learning plan with references from my selected books.",
    selectedBookIds: A4, selectedBooks: A4.map(book), exclusiveBooks: false,
    mode: "full", includeKeys: null, language: "en", scope: "whole",
    acceptance: "honest refusal/clarification allowed; must be clean + specific, no state mutation",
  },
];
const manifest = {
  round: "adversarial §48", seed: "adversarial-handpicked-20261118", caseCount: cases.length,
  cases,
};
fs.writeFileSync("/tmp/opencode/fuzz/runs-fuzz/adversarial-manifest.json", JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(cases.map(c=>`${c.idx} ${c.tag}: ${c.instruction} books=${c.selectedBooks.map(b=>b.title).join(' | ')}`), null, 2));
