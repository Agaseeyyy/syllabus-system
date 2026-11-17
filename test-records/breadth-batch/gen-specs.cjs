// gen-specs.cjs — emit the 26 run specs in order.
const fs = require("node:fs");
const path = require("node:path");
const OUT = "/tmp/opencode/breadth/specs";
fs.mkdirSync(OUT, { recursive: true });

const S = {
  IT101: "cmweqphg30001u9seyysrzc3i",
  NET2: "cmweqs6rl0002u9senxnps20m",
  CAP: "cmwh96yj60001emsefioq8yya",
  RES: "cmwh9364l0000emsevbuas6vs",
  PROG: "cmwjqxjlz0002eusegqehxcgr",
  BSCS: "cmwkp160n0008qwse55hqkmna",
  BLIS: "cmwkp1n7r000aqwsex95gwfzr",
};

const B = {
  packetTracer: "cmua6pvec021hfu8kj5qnmfaw",
  introComputing: ["cmtsgcryz0062cz8ky1ao6x74", "cmu1j2t6d01al9g8kdbhbzzku", "cmu1kbthf01bpf18kef4hvbbj"],
  research: ["cmuvx2toz0ep3py8kxolp10ni", "cmvehvote06btst8kco3g17n5"],
  capstone: ["cmuvx2zwr0gimpy8k5ko9p28t", "cmu1lhydf03i0f18kde2p0r4r", "cmuvx2acv09a1py8kwzgl3mms", "cmuxcnvts0dh1d18ki6caa00u", "cmuvx2fz70aw6py8kxax2cp2x"],
  dsa: ["cmusrerc90013is8k0d8zmlg6", "cmuvx1v5i04rwpy8kibf6y1f3", "cmu1ksufg024mf18k4ybb2kc0"],
  networking: ["cmuvx2pat0di5py8kp45dfenh", "cmu31fbj00068xf8kty43uvt2"],
  lis: ["cmu1j2fkf01a99g8k4gsolfsg", "cmu1llml203q2f18kxhrjpkce", "cmw8vfjdt01q5iwseauuyb3uq"],
};

const specs = [
  { n: 1, tag: "F1-IT101", sid: S.IT101, mode: "full", instruction: "Generate a complete introduction to computing syllabus with a 15-week learning plan and APA references." },
  { n: 2, tag: "F2-IT101", sid: S.IT101, mode: "full", instruction: "Use the selected books as the primary sources for the learning plan.", books: B.introComputing },
  { n: 3, tag: "F3-IT101-LP", sid: S.IT101, mode: "segment", instruction: "Generate the Learning Plan only.", includeKeys: ["learning_plan"] },
  { n: 4, tag: "F4-IT101-MULTI", sid: S.IT101, mode: "segment", instruction: "Generate the Learning Plan, Course Outcomes, and Alignment of Assessment Tasks.", includeKeys: ["learning_plan", "course_outcomes", "alignment_assessment_tasks"] },
  { n: 5, tag: "F6-IT101-SEQ1", sid: S.IT101, mode: "segment", instruction: "Generate the Learning Plan first with detailed weekly topics and outcomes.", includeKeys: ["learning_plan"] },
  { n: 6, tag: "F6-IT101-SEQ2", sid: S.IT101, mode: "segment", instruction: "Now generate the Suggested Additional References consistent with the learning plan.", includeKeys: ["suggested_additional_references"] },
  { n: 7, tag: "F1-RESEARCH", sid: S.RES, mode: "full", instruction: "Generate the research methods syllabus from scratch with emphasis on research ethics." },
  { n: 8, tag: "F2-RESEARCH", sid: S.RES, mode: "full", instruction: "Use the selected research methods books as core readings.", books: B.research },
  { n: 9, tag: "F3-RESEARCH-REF", sid: S.RES, mode: "segment", instruction: "Rewrite the Suggested Additional References in APA format.", includeKeys: ["suggested_additional_references"] },
  { n: 10, tag: "F5-RESEARCH-EDIT", sid: S.RES, mode: "segment", instruction: "Update Week 5 of the Learning Plan to add a research ethics topic and reference.", includeKeys: ["learning_plan"], isRevision: true },
  { n: 11, tag: "F2-CAPSTONE", sid: S.CAP, mode: "full", instruction: "Build the capstone syllabus around the selected capstone and research guides.", books: [B.capstone[0], B.capstone[1], B.capstone[2]] },
  { n: 12, tag: "F4-CAPSTONE-MULTI", sid: S.CAP, mode: "segment", instruction: "Generate Course Outcomes and the Learning Plan for the capstone course.", includeKeys: ["course_outcomes", "learning_plan"] },
  { n: 13, tag: "F3-CAPSTONE-EXCL", sid: S.CAP, mode: "segment", instruction: "Add the selected books to Week 3 of the Learning Plan.", includeKeys: ["learning_plan"], books: B.capstone, exclusiveBooks: true },
  { n: 14, tag: "F1-PROGRAMMING", sid: S.PROG, mode: "full", instruction: "Generate a programming 1 syllabus with weekly labs and aligned references." },
  { n: 15, tag: "F3-PROGRAMMING-COUNT", sid: S.PROG, mode: "segment", instruction: "Add 2 books to Week 3.", includeKeys: ["learning_plan"], books: [B.dsa[0], B.dsa[1]] },
  { n: 16, tag: "F5-PROGRAMMING-EDIT", sid: S.PROG, mode: "segment", instruction: "Regenerate the references in Week 4 using APA 7 style, keeping the existing topics.", includeKeys: ["learning_plan"], isRevision: true },
  { n: 17, tag: "F2-NETWORKING", sid: S.NET2, mode: "full", instruction: "Use the selected networking books in the learning plan.", books: [B.packetTracer, B.networking[1]] },
  { n: 18, tag: "F3-NETWORKING-TAG", sid: S.NET2, mode: "segment", instruction: "Idagdag ang mga napiling libro sa Weeks 5-6 ng Learning Plan.", includeKeys: ["learning_plan"], books: [B.packetTracer] },
  { n: 19, tag: "F3-NETWORKING-EXCL", sid: S.NET2, mode: "segment", instruction: "Add the selected book to Weeks 5-6 of the Learning Plan exclusively.", includeKeys: ["learning_plan"], books: [B.packetTracer], exclusiveBooks: true },
  { n: 20, tag: "F2-BSCS", sid: S.BSCS, mode: "segment", instruction: "Use the selected books as core readings in the learning plan.", includeKeys: ["learning_plan"], books: [B.introComputing[0], B.introComputing[1]] },
  { n: 21, tag: "F3-BSCS-REF", sid: S.BSCS, mode: "segment", instruction: "Suggest additional references for this syllabus.", includeKeys: ["suggested_additional_references"] },
  { n: 22, tag: "F2-BLIS", sid: S.BLIS, mode: "segment", instruction: "Use the selected books in the learning plan.", includeKeys: ["learning_plan"], books: [B.lis[0], B.lis[1]] },
  { n: 23, tag: "F1-BLIS-FULL", sid: S.BLIS, mode: "full", instruction: "Regenerate the learning plan with updated references and complete the empty cells." },
  { n: 24, tag: "F3-BLIS-REF", sid: S.BLIS, mode: "segment", instruction: "Fill the empty reference cells with appropriate additional references.", includeKeys: ["suggested_additional_references"] },
  { n: 25, tag: "F4-BSCS-MULTI", sid: S.BSCS, mode: "segment", instruction: "Generate the Learning Plan and Course Outcomes sections.", includeKeys: ["learning_plan", "course_outcomes"] },
  { n: 26, tag: "FIL-BLIS", sid: S.BLIS, mode: "segment", instruction: "Idagdag ang napiling aklat sa Weeks 2-4 ng Learning Plan.", includeKeys: ["learning_plan"], books: [B.lis[0]] },
];

for (const s of specs) {
  const spec = {
    tag: s.tag,
    syllabusId: s.sid,
    mode: s.mode,
    instruction: s.instruction,
    selectedBookIds: s.books ?? [],
    exclusiveBooks: Boolean(s.exclusiveBooks),
    includeKeys: s.includeKeys ?? null,
    isRevision: Boolean(s.isRevision),
    revisionSourceId: s.isRevision ? s.sid : null,
  };
  fs.writeFileSync(path.join(OUT, `${String(s.n).padStart(2, "0")}-${s.tag}.json`), JSON.stringify(spec, null, 2));
}
console.log("wrote", specs.length, "specs");
