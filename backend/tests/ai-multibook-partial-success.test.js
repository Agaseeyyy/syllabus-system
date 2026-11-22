"use strict";

// §81 — multi-book partial success. When N instructor-selected books are
// requested and the bounded value-generation path adds a non-empty proper
// subset, the successful citations must be committed as a normal proposal and
// the missing books carried as the existing `unsupported_selection` question.
// Zero additions keep the INVALID_GENERATION refusal; a full match raises no
// question. No judge/evidence/exclusivity/duplication rule is relaxed here.

const test = require("node:test");
const assert = require("node:assert/strict");
const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
const { composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

function planStructure() {
  return { variables: [], loops: [{ name: "learning_plan", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [
    { name: "week", binding: "week_range", semantic: { confirmed: true, role: "week_range" } },
    { name: "references", binding: "references", semantic: { confirmed: true, role: "references" } },
  ] }] };
}

function book(id, title, year) {
  return { id, title, publishYear: year, publisher: `${title} Press`,
    authors: [{ name: `${title} Author` }], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
}

function planReferences(input) {
  const cell = input.catalogue[0].rows[0].cells[1];
  return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(), operations: [
    { kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null,
      mark: null, listType: null, count: 3, instruction: "Add the selected books as core readings." }] };
}

function countOccurrences(haystack, needle) {
  return haystack.split(needle).length - 1;
}

async function runScenario({ selected, initialCell, values, context }) {
  const bookLookup = require("../src/modules/book-lookup");
  context.mock.method(bookLookup, "resolveCatalogCandidates", async () => []);
  const valueCalls = [];
  const events = [];
  const result = await runOperationUpdate({
    instruction: "add reference citation for week 6-7 in the learning plan",
    keys: ["learning_plan"],
    currentContents: { learning_plan: [{ _rowId: "r1", week: "Weeks 6-7", references: initialCell, _sdgIds: "[]" }] },
    structure: planStructure(), course: { title: "Methods of Research" }, curriculumContext: {},
    priorityBooks: selected, exclusiveBooks: true,
    onEvent: (type, message) => events.push({ type, message }),
    callModel: async args => {
      const input = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      if (args.systemPrompt.startsWith("Resolve an instructor")) return planReferences(input);
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const index = valueCalls.length;
      valueCalls.push(input.feedback ?? []);
      return { values: [{ operationId: input.tasks[0].operation.id, value: values[index] ?? values[values.length - 1] }] };
    },
  });
  return { result, valueCalls, events };
}

test("3 selected / 2 added / 1 missing commits the subset and attaches the missing-only card", async context => {
  const alpha = book("alpha-id", "Alpha research methods", 2023);
  const beta = book("beta-id", "Beta needs assessment", 2024);
  const gamma = book("gamma-id", "Gamma requirements engineering", 2022);
  const alphaCitation = composeCatalogCitation(alpha);
  const betaCitation = composeCatalogCitation(beta);
  const gammaCitation = composeCatalogCitation(gamma);
  const { result, valueCalls, events } = await runScenario({
    selected: [alpha, beta, gamma], initialCell: "",
    values: [`${alphaCitation}\n${betaCitation}`, `${alphaCitation}\n${betaCitation}`],
    context,
  });
  // Repair was steered once, then the partial subset was committed.
  assert.equal(valueCalls.length, 2, "one steering repair then commit");
  assert.equal(result.groups.length, 1, "a normal proposal group exists");
  const shortfall = result.selectionShortfall;
  assert.ok(shortfall, "the engine reports a selection shortfall");
  assert.deepEqual(shortfall.question.bookIds, ["gamma-id"], "only the missing book is in the card");
  assert.deepEqual(Object.keys(shortfall.question.titles), ["gamma-id"], "only the missing title is in the card");
  assert.deepEqual([...shortfall.question.supportedBookIds].sort(), ["alpha-id", "beta-id"], "the two added books are the supported set");
  assert.equal(shortfall.question.kind, "unsupported_selection");
  assert.equal(shortfall.question.reason, "requested_addition_count_unmet");
  assert.equal(shortfall.question.selectionSource, "instructor");
  assert.deepEqual(shortfall.question.options, ["exclude", "move_to_additional", "include_anyway"]);
  assert.match(shortfall.prompt, /^Added .*; these selected books could not be added: .*Gamma requirements engineering.*Choose what to do\.$/);
  // The card is persisted on the group, not only returned to the caller.
  assert.deepEqual(result.groups[0].metadata.clarification, shortfall.question);
  // Both citations are kept verbatim, with the missing one absent.
  const candidate = applyOperationGroup([{ _rowId: "r1", week: "Weeks 6-7", references: "", _sdgIds: "[]" }],
    result.groups[0].authorization, result.groups[0].changes, planStructure());
  assert.equal(countOccurrences(candidate[0].references, alphaCitation), 1, "alpha kept");
  assert.equal(countOccurrences(candidate[0].references, betaCitation), 1, "beta kept");
  assert.equal(countOccurrences(candidate[0].references, gammaCitation), 0, "missing book not fabricated");
  assert.ok(events.some(event => event.type === "partial_fulfillment" && /Gamma requirements engineering/.test(event.message)));
  assert.ok(!events.some(event => event.type === "failed"), "no terminal failure event");
});

test("3 selected / 1 added / 2 missing commits the one verified citation and names only the missing books", async context => {
  const alpha = book("alpha-id", "Alpha research methods", 2023);
  const beta = book("beta-id", "Beta needs assessment", 2024);
  const gamma = book("gamma-id", "Gamma requirements engineering", 2022);
  const alphaCitation = composeCatalogCitation(alpha);
  const betaCitation = composeCatalogCitation(beta);
  const gammaCitation = composeCatalogCitation(gamma);
  // The single supported book is emitted on both attempts; the scaled cap no
  // longer blocks it. The other two are absent from both attempts and travel
  // as the missing-only clarification.
  const { result, valueCalls, events } = await runScenario({
    selected: [alpha, beta, gamma], initialCell: "",
    values: [alphaCitation, alphaCitation],
    context,
  });
  assert.equal(valueCalls.length, 2, "one steering repair then commit");
  assert.equal(result.groups.length, 1, "a normal proposal group exists");
  const shortfall = result.selectionShortfall;
  assert.ok(shortfall, "the engine reports a selection shortfall");
  assert.deepEqual(shortfall.question.bookIds, ["beta-id", "gamma-id"], "only the missing books are in the card");
  assert.deepEqual(Object.keys(shortfall.question.titles), ["beta-id", "gamma-id"]);
  assert.deepEqual([...shortfall.question.supportedBookIds], ["alpha-id"]);
  assert.equal(shortfall.question.kind, "unsupported_selection");
  assert.equal(shortfall.question.reason, "requested_addition_count_unmet");
  const candidate = applyOperationGroup([{ _rowId: "r1", week: "Weeks 6-7", references: "", _sdgIds: "[]" }],
    result.groups[0].authorization, result.groups[0].changes, planStructure());
  assert.equal(countOccurrences(candidate[0].references, alphaCitation), 1, "the one verified citation is committed");
  assert.equal(countOccurrences(candidate[0].references, betaCitation), 0, "missing books are not fabricated");
  assert.equal(countOccurrences(candidate[0].references, gammaCitation), 0);
  assert.ok(events.some(event => event.type === "partial_fulfillment" && /Beta needs assessment/.test(event.message)));
  assert.ok(!events.some(event => event.type === "failed"), "no terminal failure event");
});

test("3 selected / 3 added produces a normal proposal with no clarification", async context => {
  const alpha = book("alpha-id", "Alpha research methods", 2023);
  const beta = book("beta-id", "Beta needs assessment", 2024);
  const gamma = book("gamma-id", "Gamma requirements engineering", 2022);
  const all = [alpha, beta, gamma].map(composeCatalogCitation).join("\n");
  const { result, valueCalls } = await runScenario({
    selected: [alpha, beta, gamma], initialCell: "", values: [all], context,
  });
  assert.equal(valueCalls.length, 1, "no repair needed");
  assert.equal(result.groups.length, 1);
  assert.equal(result.selectionShortfall, undefined, "no shortfall returned");
  assert.equal(result.groups[0].metadata.clarification, undefined, "no card on the group");
});

test("0 selected books added keeps the INVALID_GENERATION failure with 0 operations", async context => {
  const alpha = book("alpha-id", "Alpha research methods", 2023);
  const beta = book("beta-id", "Beta needs assessment", 2024);
  const gamma = book("gamma-id", "Gamma requirements engineering", 2022);
  const retained = "Existing human-authored line, Jones, 1999. Some Press.";
  await assert.rejects(runScenario({
    selected: [alpha, beta, gamma], initialCell: retained, values: [retained, retained], context,
  }).then(() => { throw new Error("should have rejected"); }), error => {
    assert.match(error.message, /could not all be added/, "the known terminal message is unchanged");
    assert.match(error.message, /Still not added after repair: .*Alpha research methods/, "all three are named as missing");
    assert.equal(error.reasonCode, "INVALID_GENERATION");
    assert.equal(error.requiresClarification, false, "unchanged prompt-only posture");
    return true;
  });
});

test("pre-existing plus newly added books: only the missing subset is in the card and no citation is duplicated", async context => {
  const alpha = book("alpha-id", "Alpha research methods", 2023);
  const beta = book("beta-id", "Beta needs assessment", 2024);
  const gamma = book("gamma-id", "Gamma requirements engineering", 2022);
  const alphaCitation = composeCatalogCitation(alpha);
  const betaCitation = composeCatalogCitation(beta);
  const { result } = await runScenario({
    selected: [alpha, beta, gamma], initialCell: alphaCitation,
    // attempt 2 duplicates alpha (kept line) and adds beta; gamma stays missing
    values: [`${alphaCitation}\n${betaCitation}`, `${alphaCitation}\n${alphaCitation}\n${betaCitation}`],
    context,
  });
  assert.ok(result.selectionShortfall, "partial success detected");
  assert.deepEqual(result.selectionShortfall.question.bookIds, ["gamma-id"], "card names gamma only");
  assert.deepEqual([...result.selectionShortfall.question.supportedBookIds].sort(), ["alpha-id", "beta-id"]);
  const group = result.groups[0];
  assert.equal(group.metadata.clarification.bookIds.length, 1, "group card also names only gamma");
  const candidate = applyOperationGroup([{ _rowId: "r1", week: "Weeks 6-7", references: alphaCitation, _sdgIds: "[]" }],
    group.authorization, group.changes, planStructure());
  assert.equal(countOccurrences(candidate[0].references, alphaCitation), 1, "no duplicated alpha citation");
  assert.equal(countOccurrences(candidate[0].references, betaCitation), 1, "beta added once");
  assert.ok(candidate[0].references.includes(alphaCitation) && candidate[0].references.includes(betaCitation));
});

