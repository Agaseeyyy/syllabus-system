"use strict";

// live B4 (retest-r5): "Replace the citation in Weeks 2-3 of the Learning Plan.
// Only use references published in 2019 or later." with a NULL-year selected
// book produced a proposal in which the book was ABSENT with NO event: no
// refusal, no drop wording. The chunked/single-call seed paths already reported
// "without a publication year in the catalog" (fc4a02ce), but the
// operations/replace path seeded the book without that reporting, so the
// exclusion was silent. The boundary event below is emitted once per run, as
// soon as the citation policy is known, for every path.

const test = require("node:test");
const assert = require("node:assert/strict");
const { reportSelectedBookDrops } = require("../src/modules/ai/ai.service");

const B4 = "Replace the citation in Weeks 2-3 of the Learning Plan. Only use references published in 2019 or later.";
const YEAR_POLICY = { yearFloor: 2019, allowedSourceTags: ["CSPC_LIBRARY", "OPEN_ALEX", "OAPEN"],
  excludedBookIds: [], excludedTitles: [], requestedCount: null, countMode: "replace", generalReadingTitles: [] };

const nullYearBook = { id: "cmu1mlzzt06aif18kn07og7m2", title: "Workbook in network core competencies for computer system servicing",
  publishYear: null, publisher: "Reserve Section", authors: [{ name: "Benitez, Ian P" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
const oldBook = { id: "old-book", title: "Legacy networking", publishYear: 2015, publisher: "Press",
  authors: [{ name: "Old, A" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
const currentBook = { id: "current-book", title: "Recent networking", publishYear: 2023, publisher: "Press",
  authors: [{ name: "New, A" }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };

function collect(priorityBooks, citationRequest = YEAR_POLICY, instruction = B4) {
  const events = [];
  const message = reportSelectedBookDrops({ priorityBooks, citationRequest, instruction,
    onEvent: (type, text) => events.push({ type, text }) });
  return { events, message };
}

test("B4: a NULL-year selected book emits the corrected missing-year wording, not 'published before'", () => {
  const { events, message } = collect([nullYearBook]);
  assert.equal(events.length, 1, "the drop is reported, never silent");
  assert.equal(events[0].type, "citation_selection");
  assert.match(events[0].text, /instructor-selected book\(s\) were not used/);
  assert.match(events[0].text, /without a publication year in the catalog/);
  assert.doesNotMatch(events[0].text, /published before/, "a NULL year is not 'published before' anything");
  assert.match(events[0].text, /No selected book could be used under this request/);
  assert.equal(message, events[0].text, "the reuseable message matches the emitted event");
});

test("the three drop reasons are disjoint and named correctly", () => {
  const outOfCatalog = { ...oldBook, sourceTags: ["UNLISTED"], publishYear: 2023 };
  const { events } = collect([nullYearBook, oldBook, outOfCatalog]);
  assert.equal(events.length, 1);
  assert.match(events[0].text, /3 instructor-selected book\(s\) were not used/);
  assert.match(events[0].text, /1 without a publication year in the catalog/);
  assert.match(events[0].text, /1 published before 2019/);
  assert.match(events[0].text, /1 outside the requested source catalogs/);
});

test("the model-read year floor (no literal parser match) still reports the drop", () => {
  // "published in 2019 or later" is not matched by referenceYearWindow's
  // since/from regex; only resolveCitationRequest's model read supplies 2019.
  const { events } = collect([nullYearBook], YEAR_POLICY, B4);
  assert.match(events[0].text, /without a publication year in the catalog/);
  assert.equal(events.length, 1);
});

test("an eligible selected book emits no drop event", () => {
  const { events, message } = collect([currentBook]);
  assert.equal(events.length, 0);
  assert.equal(message, null);
});

test("an empty selection emits no drop event", () => {
  const { events, message } = collect([]);
  assert.equal(events.length, 0);
  assert.equal(message, null);
});

test("a dropped book alongside an eligible one reports the remaining book will be used", () => {
  const { events } = collect([nullYearBook, currentBook]);
  assert.equal(events.length, 1);
  assert.match(events[0].text, /1 instructor-selected book\(s\) were not used/);
  assert.match(events[0].text, /The remaining book\(s\) will be used for this draft/);
});
