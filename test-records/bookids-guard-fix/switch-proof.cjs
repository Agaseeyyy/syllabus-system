"use strict";
// §141 — live proof of the BOOK_SELECTION_GUARD kill switch against the shipped
// module (no LLM, no DB, no draft writes). Prints a receipt to stdout.
const assert = require("node:assert/strict");

async function probe(guardValue) {
  if (guardValue === undefined) delete process.env.BOOK_SELECTION_GUARD;
  else process.env.BOOK_SELECTION_GUARD = guardValue;
  delete require.cache[require.resolve("../../backend/src/modules/ai/generation/additional-reference-view")];
  const { renderAdditionalReferenceViews } = require("../../backend/src/modules/ai/generation/additional-reference-view");
  const book = { id: "allowed-book", title: "Assessed volume", sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  const events = [];
  const result = { additional: "" };
  let threw = null;
  try {
    await renderAdditionalReferenceViews({ keys: ["additional"], result, structure: { variables: [] },
      citationPlans: new Map([["plan", { selectedBooks: [book], mappings: [] }]]), referenceEvidenceByKey: {},
      onEvent: (...args) => events.push(args),
      callModel: async () => ({ selections: [{ key: "additional", bookIds: ["invented-book"] }] }),
    });
  } catch (error) { threw = error; }
  return { guardValue: guardValue ?? "(unset)", threw: threw ? String(threw.message).slice(0, 120) : null,
    guardEvents: events.filter(([type]) => type === "book_selection_guard").map(([, message]) => message),
    resultUnchanged: result.additional === "" };
}

(async () => {
  const strict = await probe("strict");
  assert.match(strict.threw, /AI output failed validation/);
  const tolerant = await probe(undefined);
  assert.equal(tolerant.threw, null);
  assert.deepEqual(tolerant.guardEvents, ["book_selection_guard: dropped 1 unrecognized/extra book id(s)"]);
  assert.equal(tolerant.resultUnchanged, true);
  const receipt = { at: new Date().toISOString(), strict, tolerant, verdict: "switch proven live" };
  require("node:fs").writeFileSync(`${__dirname}/switch-proof.json`, JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt, null, 2));
})().catch(error => { console.error(error.stack); process.exit(1); });
