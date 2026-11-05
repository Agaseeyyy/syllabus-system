"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { bibliographyIds, assessCitationCell } = require("../scripts/audit-citation-matching");

test("audit matches every exact identifier in the References section", () => {
  const ids = bibliographyIds('<h4>Tools</h4><ul><li><a href="https://x/?biblionumber=999">Tool</a></li></ul><h4>References</h4><ul><li><a href="https://x/?biblionumber=12">Book</a></li><li>Other https://doi.org/10.1234/example.</li></ul>');
  assert.deepEqual([...ids], ["b:12", "d:10.1234/example"]);
  assert.deepEqual(assessCitationCell('Book https://x/?biblionumber=12\nOther https://doi.org/10.1234/example.', ids), { applicable: true, ids: ["b:12", "d:10.1234/example"], missing: [] });
  assert.deepEqual(assessCitationCell('Book https://x/?biblionumber=123', ids).missing, ["b:123"]);
  assert.deepEqual(assessCitationCell('Book https://x/?biblionumber=12\nMissing https://x/?biblionumber=999', ids).missing, ["b:999"]);
  assert.equal(assessCitationCell('N/A', ids).applicable, false);
  assert.deepEqual(assessCitationCell('Unknown book without identifier', ids).ids, []);
});
