"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createCitationLedger } = require("../src/modules/ai/references/citation-ledger");

const LINKED = "Tanenbaum, A. (2021). Computer Networks. 7th ed. [ref:F51a8Bc9](#ref-F51a8Bc9)";

test("a claimed source is recognised in a citation line by its catalog id", () => {
  const ledger = createCitationLedger();
  ledger.claim({ refId: "F51a8Bc9", title: "Computer Networks" });
  assert.deepEqual(ledger.claimed([LINKED]), [LINKED]);
  assert.deepEqual(ledger.claimed(["Kurose, J. (2022). Computer Networking: A Top-Down Approach."]), []);
});

test("a claimed source is recognised by title when no id is carried", () => {
  const ledger = createCitationLedger();
  ledger.claim({ title: "Modern Operating Systems" });
  assert.deepEqual(ledger.claimed(["Tanenbaum. (2023). Modern Operating Systems, 5th ed."]),
    ["Tanenbaum. (2023). Modern Operating Systems, 5th ed."]);
});

test("a very short title is not treated as duplicate evidence", () => {
  const ledger = createCitationLedger();
  ledger.claim({ title: "Sex" });
  assert.deepEqual(ledger.claimed(["de Soto. (2000). Sex, Gender and the City."]), []);
});

test("an empty ledger claims nothing", () => {
  assert.deepEqual(createCitationLedger().claimed([LINKED, "anything"]), []);
});
test("a rejected attempt can release its claims before the retry", () => {
  const ledger = createCitationLedger();
  ledger.claim({ refId: "K1", title: "Modern Operating Systems" });
  const mark = ledger.snapshot();
  ledger.claim({ refId: "K2", title: "Computer Networks" });
  assert.equal(ledger.claimed(["Tanenbaum. (2021). Computer Networks."]).length, 1);
  ledger.restore(mark);
  assert.deepEqual(ledger.claimed(["Tanenbaum. (2021). Computer Networks."]), [],
    "the rejected attempt's source is not a duplicate on retry");
  assert.equal(ledger.claimed(["Tanenbaum. (2023). Modern Operating Systems, 5th ed."]).length, 1,
    "claims made before the attempt survive");
});
