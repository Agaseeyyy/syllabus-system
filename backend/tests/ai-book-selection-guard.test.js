"use strict";

// §141 — focused tests for the book-selection guard. No network, no DB, no
// user drafts. Strict-mode calls are explicit so the default (tolerant) is
// exercised everywhere else.
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  renderAdditionalReferenceViews, bookSelectionGuardMode, sanitizeSelectionBookIds, additionsWithinLimits,
} = require("../src/modules/ai/generation/additional-reference-view");
const { sectionConcurrency } = require("../src/modules/ai/generation/run-section-passes");
const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { citationLinesFromReferenceText } = require("../src/modules/ai/references/citation-matching");
const { REFERENCE_TOTAL_ENTRIES, SUPP_MAX_CITES } = require("../src/modules/ai/references/constants");

const makeBooks = (count, tag = "CSPC_LIBRARY") => Array.from({ length: count }, (_, index) => ({
  id: `b-${index}`, title: `Volume ${index}`, publisher: "Campus Press", publishYear: 2026,
  sourceTags: [tag], authors: [], sourceUrls: [],
}));
const warnEvents = events => events.filter(([type]) => type === "book_selection_guard");
const droppedMessage = n => `book_selection_guard: dropped ${n} unrecognized/extra book id(s)`;

async function runView({ books, selections, keys = ["additional"], result, evidence = {}, guardEnv, callModel }) {
  const events = [];
  let calls = 0;
  await renderAdditionalReferenceViews({
    keys, result: result ?? Object.fromEntries(keys.map(key => [key, ""])), structure: { variables: [] },
    citationPlans: new Map([["plan", { selectedBooks: books, mappings: [] }]]), referenceEvidenceByKey: evidence,
    guardEnv, onEvent: (...args) => events.push(args),
    callModel: async (...args) => { calls++; return (callModel ?? (async () => ({ selections })))(...args); },
  });
  return { events, calls };
}

test("guard mode defaults to tolerant; only strict restores fail-closed", () => {
  assert.equal(bookSelectionGuardMode(undefined), "tolerant");
  assert.equal(bookSelectionGuardMode(""), "tolerant");
  assert.equal(bookSelectionGuardMode("STRICT"), "strict");
  assert.equal(bookSelectionGuardMode(" strict "), "strict");
  assert.equal(bookSelectionGuardMode("legacy"), "tolerant");
});

test("tolerant guard drops unrecognized book ids, emits the warning, and never cites them", async () => {
  const books = makeBooks(3);
  const result = { additional: "" };
  const evidence = {};
  const { events } = await runView({ books, evidence, result,
    selections: [{ key: "additional", bookIds: [books[0].id, "invented-2026", books[1].id] }] });
  assert.equal(warnEvents(events)[0][1], droppedMessage(1));
  assert.deepEqual(citationLinesFromReferenceText(result.additional), [canonicalCitation(books[0]), canonicalCitation(books[1])]);
  assert.deepEqual(evidence.additional.map(item => item.bookId), [books[0].id, books[1].id]);
});

test("tolerant guard truncates an over-limit selection and reports every dropped id", async () => {
  const books = makeBooks(REFERENCE_TOTAL_ENTRIES + 3);
  const result = { additional: "" };
  const evidence = {};
  const { events } = await runView({ books, evidence, result,
    selections: [{ key: "additional", bookIds: books.map(book => book.id) }] });
  assert.equal(warnEvents(events)[0][1], droppedMessage(3));
  assert.equal(evidence.additional.length, REFERENCE_TOTAL_ENTRIES);
  assert.equal(citationLinesFromReferenceText(result.additional).length, REFERENCE_TOTAL_ENTRIES);
});

test("tolerant guard counts duplicates as extra ids and keeps one candidate", async () => {
  const books = makeBooks(3);
  const result = { additional: "" };
  const evidence = {};
  const { events } = await runView({ books, evidence, result,
    selections: [{ key: "additional", bookIds: [books[0].id, books[0].id, books[1].id] }] });
  assert.equal(warnEvents(events)[0][1], droppedMessage(1));
  assert.deepEqual(evidence.additional.map(item => item.bookId), [books[0].id, books[1].id]);
});

test("tolerant guard truncates supplementary overflow instead of throwing (§140 L4 shape)", async () => {
  const books = makeBooks(SUPP_MAX_CITES + 1, "OAPEN");
  const result = { additional: "<h4>Tools</h4><p>Zotero</p>" };
  const evidence = {};
  const { events } = await runView({ books, evidence, result,
    selections: [{ key: "additional", bookIds: books.map(book => book.id) }] });
  assert.equal(evidence.additional.length, SUPP_MAX_CITES);
  assert.ok(warnEvents(events).some(([, message]) => message === droppedMessage(1)));
  assert.ok(result.additional.includes("Zotero"));
});

test("structurally malformed output gets exactly one retry, then fails the view only", async () => {
  const books = makeBooks(2);
  const result = { additional: "" };
  const evidence = {};
  const fail = Object.assign(new Error("AI output failed validation: unrecognized key text"), { status: "AI_INVALID_OUTPUT" });
  const { events, calls } = await runView({ books, result, evidence, callModel: async () => { throw fail; } });
  assert.equal(calls, 2);
  assert.deepEqual(result, { additional: "" });
  assert.deepEqual(evidence, {});
  assert.ok(warnEvents(events).some(([, message]) => /section failed after one retry/.test(message)));
});

test("a malformed first attempt followed by a clean retry still succeeds", async () => {
  const books = makeBooks(2);
  const result = { additional: "" };
  const evidence = {};
  const fail = Object.assign(new Error("AI returned invalid JSON"), { status: "AI_INVALID_JSON" });
  let attempt = 0;
  const { events, calls } = await runView({ books, result, evidence, callModel: async () => {
    attempt++;
    if (attempt === 1) throw fail;
    return { selections: [{ key: "additional", bookIds: [books[1].id] }] };
  } });
  assert.equal(calls, 2);
  assert.deepEqual(evidence.additional.map(item => item.bookId), [books[1].id]);
  assert.equal(warnEvents(events).length, 0);
});

test("strict mode restores fail-closed validation and the book-limit throw", async () => {
  const books = makeBooks(2);
  await assert.rejects(runView({ books, guardEnv: "strict",
    selections: [{ key: "additional", bookIds: [books[0].id, "invented-2026"] }] }), /AI output failed validation/);
  const supplementary = makeBooks(SUPP_MAX_CITES + 1, "OAPEN");
  await assert.rejects(runView({ books: supplementary, guardEnv: "strict",
    selections: [{ key: "additional", bookIds: supplementary.map(book => book.id) }] }), /exceeds the book limits/);
});

test("combined over-limit views fail the view at section level, never the whole run", async () => {
  const books = makeBooks(REFERENCE_TOTAL_ENTRIES + 1);
  const result = { first: "", second: "" };
  const evidence = {};
  const { events } = await runView({ books, keys: ["first", "second"], result, evidence,
    selections: [{ key: "first", bookIds: books.slice(0, 8).map(book => book.id) },
      { key: "second", bookIds: books.slice(8, 16).map(book => book.id) }] });
  assert.deepEqual(result, { first: "", second: "" });
  assert.deepEqual(evidence, {});
  assert.ok(warnEvents(events).some(([, message]) => /section failed \(combined/.test(message)));
});

test("guard is concurrency-independent: section executor values are unchanged at 1 and 2", async () => {
  const books = makeBooks(3);
  const selection = { selections: [{ key: "additional", bookIds: [books[0].id, "invented-2026", books[1].id] }] };
  const previous = process.env.AI_SECTION_CONCURRENCY;
  try {
    const runs = [];
    for (const concurrency of ["1", "2"]) {
      process.env.AI_SECTION_CONCURRENCY = concurrency;
      assert.equal(sectionConcurrency(), Number(concurrency));
      const result = { additional: "" };
      const evidence = {};
      const { events, calls } = await runView({ books, result, evidence,
        selections: selection.selections.map(item => ({ ...item, bookIds: [...item.bookIds] })) });
      runs.push({ result: structuredClone(result), evidence: structuredClone(evidence), events: structuredClone(events), calls });
    }
    assert.deepEqual(runs[0], runs[1]);
    assert.equal(runs[0].calls, 1);
  } finally {
    if (previous === undefined) delete process.env.AI_SECTION_CONCURRENCY;
    else process.env.AI_SECTION_CONCURRENCY = previous;
  }
});

test("sanitizer and limiter are pure: no allowed-set mutation and no authored-entry removal", () => {
  const books = makeBooks(3);
  const allowed = new Set(books.map(book => book.id));
  const response = { selections: [{ bookIds: ["nope", books[0].id, books[0].id, books[2].id] }] };
  sanitizeSelectionBookIds(response, allowed, () => {});
  assert.deepEqual(response.selections[0].bookIds, [books[0].id, books[2].id]);
  assert.deepEqual([...allowed], books.map(book => book.id));
  const existing = [books[0]];
  const kept = additionsWithinLimits([books[1], books[0]], existing);
  assert.deepEqual(kept.map(book => book.id), [books[1].id]);
  assert.equal(existing.length, 1);
});
