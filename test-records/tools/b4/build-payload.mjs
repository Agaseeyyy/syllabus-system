// B4: build a fresh generation payload from the live draft GET response.
// Usage: node build-payload.mjs <TAG> <sectionKey> <instructionFile> <outFile>
import fs from "node:fs";
const [TAG, SECTION, INSTR_FILE, OUT_FILE] = process.argv.slice(2);
const jar = fs.readFileSync("/tmp/opencode/b4/cookies.txt", "utf8").trim();
const draft = JSON.parse(fs.readFileSync("/tmp/opencode/b4/draft-before.json", "utf8"));
const instruction = fs.readFileSync(INSTR_FILE, "utf8").trim();
const contents = draft.contents ?? {};
const contextSections = Object.fromEntries(
  Object.entries(contents).filter(([k]) => k !== SECTION && !k.startsWith("_")),
);
const payload = {
  syllabusId: draft.id,
  mode: "segment",
  includeKeys: [SECTION],
  contextSections,
  currentContents: contents,
  instruction,
  withBookLookup: true,
  exclusiveBooks: false,
  standardsRevision: draft.standardsRevision,
  requestId: `b4-${TAG}-${Date.now()}`,
  baseUpdatedAt: draft.updatedAt,
};
fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2));
console.log(TAG, "payload built", OUT_FILE, "baseUpdatedAt", draft.updatedAt, "instruction", instruction.slice(0, 100));
