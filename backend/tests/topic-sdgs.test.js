const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { resolveTopicSdgs, validateSdgContents, getCourseSdgIds, parseSdgIds } = require("../src/modules/sdg");
const { applyGroupToContents } = require("../src/modules/ai/generation/delta-merger");
const { COURSE_SDG_IDS, COURSE_SDG_SELECTION, TOPIC_ROW_ID, TOPIC_SDG_IDS } = require("@syllabus-system/shared");
const structure = {
  variables: [{ name: "anything", binding: "sdg_focus" }],
  loops: [{ name: "arbitraryRows", label: "Any renamed heading", semantic: { id: randomUUID(), role: "learning_plan", confirmed: true },
    fields: [{ name: "arbitraryCell", semantic: { id: randomUUID(), role: "learning_content", confirmed: true } }] }],
};
const contents = row => ({ arbitraryRows: [row] });
const row = ids => ({ arbitraryCell: "<p>Research methods</p>", [TOPIC_SDG_IDS]: JSON.stringify(ids) });

test("course scope uses catalog IDs and an explicit empty selection overrides legacy text", () => {
  assert.deepEqual(getCourseSdgIds(structure, { [COURSE_SDG_SELECTION]: [] }, { anything: "SDG 4: Quality Education" }), []);
  assert.deepEqual(getCourseSdgIds(structure, { anything: ["SDG4"] }), ["SDG4"]);
  assert.deepEqual(parseSdgIds(["SDG4", "SDG4"]), ["SDG4"]);
  assert.throws(() => parseSdgIds(["SDG99"]), /official catalog/);
});

test("semantic roles survive renamed headings and keys, and leave other tables alone", () => {
  const other = { ...structure.loops[0], name: "other", semantic: { role: "course_requirements" } };
  const original = { ...contents(row(["SDG4"])), other: [{ arbitraryCell: "SDG17" }] };
  const resolved = resolveTopicSdgs(original, { ...structure, loops: [...structure.loops, other] }, ["SDG4"]);
  assert.match(resolved.contents.arbitraryRows[0].arbitraryCell, /\(4\) Quality Education/);
  assert.deepEqual(resolved.contents.other, original.other);
  assert.equal(original.arbitraryRows[0].arbitraryCell, "<p>Research methods</p>");
});

test("structured and inline references must be a subset; goals are optional when scope is empty", () => {
  assert.throws(() => resolveTopicSdgs(contents(row(["SDG17"])), structure, ["SDG4"]), /must belong/);
  for (const text of ["SDG17", "SDG 17", "SDGs 4 & 17", "SDG99"]) {
    assert.throws(() => resolveTopicSdgs(contents({ arbitraryCell: text }), structure, ["SDG4"]));
  }
  assert.doesNotThrow(() => resolveTopicSdgs(contents(row([])), structure, []));
});

test("normalization renders exactly once, preserves rich text, and clearing removes the generated annotation", () => {
  const first = resolveTopicSdgs(contents(row(["SDG4"])), structure, ["SDG4"], "draft");
  const second = resolveTopicSdgs(first.contents, structure, ["SDG4"], "draft");
  assert.deepEqual(first.contents, second.contents);
  const cleared = resolveTopicSdgs(contents({ ...first.contents.arbitraryRows[0], [TOPIC_SDG_IDS]: "[]" }), structure, ["SDG4"]);
  assert.equal(cleared.contents.arbitraryRows[0].arbitraryCell, "<p>Research methods</p>");
});

test("persisted topic identities and selections travel with reordered rows", () => {
  const original = { arbitraryRows: [row(["SDG4"]), { arbitraryCell: "<b>Infrastructure</b>", [TOPIC_SDG_IDS]: '["SDG9"]' }] };
  const first = resolveTopicSdgs(original, structure, ["SDG4", "SDG9"], "draft");
  assert.deepEqual(first.contents, resolveTopicSdgs(original, structure, ["SDG4", "SDG9"], "draft").contents);
  const reversed = resolveTopicSdgs({ ...first.contents, arbitraryRows: [...first.contents.arbitraryRows].reverse() }, structure, ["SDG4", "SDG9"]);
  assert.deepEqual(reversed.topics, first.topics);
  const duplicate = first.contents.arbitraryRows[0];
  assert.throws(() => resolveTopicSdgs({ arbitraryRows: [duplicate, duplicate] }, structure, ["SDG4"]), /unique stable IDs/);
});

test("the export gate rejects out-of-course references and normalizes valid legacy content", () => {
  assert.throws(() => validateSdgContents({ ...contents(row(["SDG17"])), anything: "SDG4", [COURSE_SDG_IDS]: '["SDG4"]' }, structure), /must belong/);
  assert.throws(() => validateSdgContents({ ...contents(row(["SDG17"])), anything: "SDG4", [COURSE_SDG_IDS]: '["SDG17"]' }, structure), /header must match/);
  const resolved = validateSdgContents({ ...contents({ arbitraryCell: "Research — SDG 4: Quality Education", [TOPIC_SDG_IDS]: '["SDG4"]' }), anything: "SDG 4: Quality Education" }, structure);
  assert.equal(resolved.arbitraryRows[0][TOPIC_SDG_IDS], '["SDG4"]');
});

test("legacy drafts remain readable for correction while the same data fails writes", () => {
  const invalid = contents(row(["SDG17"]));
  const readable = resolveTopicSdgs(invalid, structure, ["SDG4"], "draft", { strict: false });
  assert.equal(readable.issues.length, 1);
  assert.equal(readable.contents.arbitraryRows[0][TOPIC_SDG_IDS], '["SDG17"]');
  assert.throws(() => resolveTopicSdgs(readable.contents, structure, ["SDG4"]), /must belong/);
});

test("AI edits retain row identity, retain structured goals, and reject unsupported goals", () => {
  const baseline = resolveTopicSdgs(contents(row([])), structure, ["SDG4"], "draft").contents;
  const revise = text => applyGroupToContents({ contents: baseline, structure,
    group: { targetSection: "arbitraryRows", operation: "REFINE", targetRowIndex: 0, changes: { patch: { arbitraryCell: text } } } }).updatedContents;
  const proposed = revise("<p>Research — SDG4</p>");
  proposed.arbitraryRows[0][TOPIC_SDG_IDS] = '["SDG4"]';
  const valid = resolveTopicSdgs(proposed, structure, ["SDG4"]).contents;
  assert.equal(valid.arbitraryRows[0][TOPIC_ROW_ID], baseline.arbitraryRows[0][TOPIC_ROW_ID]);
  assert.equal(valid.arbitraryRows[0][TOPIC_SDG_IDS], '["SDG4"]');
  assert.throws(() => resolveTopicSdgs(revise("<p>Research — SDG17</p>"), structure, ["SDG4"]), /must belong/);
});
