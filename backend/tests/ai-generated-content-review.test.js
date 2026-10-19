"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { richTextReviewUnits, richTextReviewShape, alignRichTextReviewUnits } = require("@syllabus-system/shared");
const { reviewGroupFields } = require("../src/modules/syllabus/services/ai-update-field-review");

test("generated table choices preserve existing rejected cells and merged geometry", () => {
  const baseline = '<table><tr><th colspan="2">Heading</th></tr><tr><td>Old A</td><td>Old B</td></tr></table>';
  const proposed = baseline.replace("Old A", "New A").replace("Old B", "New B");
  const group = { operation: "REGENERATE", targetSection: "assessment", changes: proposed,
    authorization: { mode: "section_text", targetSection: "assessment" } };
  const units = richTextReviewUnits(proposed);
  const accepted = units.find(unit => unit.html === "New A");
  const rejected = units.find(unit => unit.html === "New B");
  const staged = reviewGroupFields({ group, contents: { assessment: baseline }, decisions: [
    { rowIndex: 0, field: accepted.key, nodeIds: accepted.nodeIds, decision: "accept" },
    { rowIndex: 0, field: rejected.key, nodeIds: rejected.nodeIds, decision: "reject" },
  ] });
  assert.equal(staged.group.changes, baseline);
  assert.equal(staged.staged, true);
  assert.equal(staged.complete, false);
  const applied = reviewGroupFields({ group: staged.storedGroup, contents: { assessment: baseline } });
  assert.equal(applied.group.changes, baseline.replace("Old A", "New A"));
  assert.equal(richTextReviewShape(applied.group.changes), richTextReviewShape(proposed));
  assert.equal(applied.complete, true);
});

test("legacy selected-section proposals permit review of newly generated rich-text cells", () => {
  const proposed = '<table><tr><td colspan="2">Heading</td></tr><tr><td>Keep this</td><td>Reject this</td></tr></table>';
  const group = { operation: "REGENERATE", targetSection: "assessment", changes: proposed };
  const unit = richTextReviewUnits(proposed).find(unit => unit.html === "Reject this");
  const staged = reviewGroupFields({ group, contents: {}, decisions: [
    { rowIndex: 0, field: unit.key, nodeIds: unit.nodeIds, decision: "reject" },
  ] });
  assert.equal(staged.group.changes, "");
  const applied = reviewGroupFields({ group: staged.storedGroup, contents: {} });
  assert.equal(applied.group.changes, proposed.replace("Reject this", ""));
  assert.equal(richTextReviewShape(applied.group.changes), richTextReviewShape(proposed));
});

test("generated content review rejects unknown, duplicate and forged cell addresses", () => {
  const group = { operation: "REGENERATE", targetSection: "assessment", changes: "<p>New text</p>",
    authorization: { mode: "section_text", targetSection: "assessment" } };
  const unit = richTextReviewUnits(group.changes)[0];
  const decision = { rowIndex: 0, field: unit.key, nodeIds: unit.nodeIds, decision: "accept" };
  for (const decisions of [
    [{ ...decision, field: "unknown" }],
    [decision, decision],
    [{ ...decision, nodeIds: ["forged-node"] }],
    [{ ...decision, rowIndex: 1 }],
  ]) assert.throws(() => reviewGroupFields({ group, contents: {}, decisions }), /does not match/);
});

test("whole generated fields can be accepted or rejected without changing another field", () => {
  const group = { operation: "REGENERATE", targetSection: "authored", changes: "New text",
    authorization: { mode: "section_text", targetSection: "authored" } };
  for (const decision of ["accept", "reject"]) {
    const review = reviewGroupFields({ group, contents: { authored: "Old text", untouched: "Keep" },
      decisions: [{ rowIndex: 0, field: "authored", decision }] });
    assert.equal(review.group.changes, decision === "accept" ? "New text" : "Old text");
    assert.equal(review.complete, true);
  }
});

test("formatting does not change cell layout and reordered rows do not restore unrelated values", () => {
  const baseline = '<table><tr><td>First</td></tr><tr><td>Second</td></tr></table>';
  assert.equal(richTextReviewShape(baseline), richTextReviewShape(baseline.replace("First", "<strong>First</strong>")));
  const proposed = '<table><tr><td>Second</td></tr><tr><td>First</td></tr></table>';
  const unit = richTextReviewUnits(proposed)[0];
  const group = { operation: "REGENERATE", targetSection: "assessment", changes: proposed,
    authorization: { mode: "section_text", targetSection: "assessment" } };
  const staged = reviewGroupFields({ group, contents: { assessment: baseline }, decisions: [
    { rowIndex: 0, field: unit.key, nodeIds: unit.nodeIds, decision: "reject" },
  ] });
  const applied = reviewGroupFields({ group: staged.storedGroup, contents: { assessment: baseline } });
  assert.equal(applied.group.changes, '<table><tr><td></td></tr><tr><td>First</td></tr></table>');
});

test("generated cells align locally after headings, rows and wrappers change", () => {
  const baseline = '<h3>Original rubric</h3><table><tr><th>Criteria</th><th>Rating</th></tr><tr><td>Logic</td><td>Original logic</td></tr><tr><td>Clarity</td><td>Original clarity</td></tr></table>';
  const proposed = '<div><p>Revised rubric</p><p>New instructions</p><table><tr><td>Criteria</td><td>Rating</td></tr><tr><td>New criterion</td><td>New descriptor</td></tr><tr><td>Logic</td><td>Revised logic</td></tr><tr><td>Clarity</td><td>Original clarity</td></tr></table></div>';
  const aligned = alignRichTextReviewUnits(baseline, proposed);
  assert.equal(aligned.find(entry => entry.suggested?.html === "Revised logic").current.html, "Original logic");
  assert.equal(aligned.find(entry => entry.suggested?.html === "Original clarity").current.html, "Original clarity");
  assert.equal(aligned.find(entry => entry.suggested?.html === "Criteria").current.html, "Criteria");
  assert.equal(aligned.find(entry => entry.suggested?.html === "New descriptor").current, undefined);
  const unit = richTextReviewUnits(proposed).find(unit => unit.html === "Revised logic");
  const group = { operation: "REGENERATE", targetSection: "assessment", changes: proposed,
    authorization: { mode: "section_text", targetSection: "assessment" } };
  const staged = reviewGroupFields({ group, contents: { assessment: baseline }, decisions: [
    { rowIndex: 0, field: unit.key, nodeIds: unit.nodeIds, decision: "reject" },
  ] });
  const applied = reviewGroupFields({ group: staged.storedGroup, contents: { assessment: baseline } });
  assert.equal(applied.group.changes, proposed.replace("Revised logic", "Original logic"));
});

test("removed blocks stay explicit and ambiguous blocks are not paired", () => {
  const aligned = alignRichTextReviewUnits('<p>Keep</p><p>Removed</p>', '<h4>Keep</h4><p>New A</p><p>New B</p>');
  assert.equal(aligned.find(entry => entry.suggested?.html === "Keep").current.html, "Keep");
  assert.equal(aligned.find(entry => entry.current?.html === "Removed").suggested, undefined);
  assert.equal(aligned.find(entry => entry.suggested?.html === "New A").current, undefined);
});
