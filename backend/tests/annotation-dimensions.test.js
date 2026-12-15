const test = require("node:test");
const assert = require("node:assert/strict");

const {
  ANNOTATION_ATTRIBUTE,
  ANNOTATION_DIMENSIONS,
  ANNOTATION_KEYS,
  computeAnnotationCoverage,
  countAnnotations,
  getAnnotationDimension,
  isAnnotationKey,
  normalizeAnnotationKey,
  readAnnotationKeys,
} = require("@syllabus-system/shared");

test("annotation dimensions are the three built-in keys with their DOCX highlight", () => {
  assert.equal(ANNOTATION_ATTRIBUTE, "data-annotation");
  assert.deepEqual(ANNOTATION_KEYS, ["sdg", "gad", "ai"]);
  assert.deepEqual(
    ANNOTATION_DIMENSIONS.map((dimension) => [dimension.key, dimension.label, dimension.docxHighlight, dimension.cssClass]),
    [
      ["sdg", "SDG", "cyan", "annotation-sdg"],
      ["gad", "GAD", "yellow", "annotation-gad"],
      ["ai", "AI", "green", "annotation-ai"],
    ],
  );
  // The stored value is the key: no dimension carries a colour name anywhere
  // except the export/CSS maps.
  assert.equal(getAnnotationDimension("gad")?.docxHighlight, "yellow");
  assert.equal(getAnnotationDimension("red"), undefined);
  assert.equal(isAnnotationKey("ai"), true);
  assert.equal(isAnnotationKey("AI"), false, "keys are lower-case");
  assert.equal(isAnnotationKey(undefined), false);
  // One lenient normaliser for every raw input path; isAnnotationKey stays the
  // strict guard for values that are already normalised.
  assert.equal(normalizeAnnotationKey(" SDG "), "sdg");
  assert.equal(normalizeAnnotationKey("GAD"), "gad");
  assert.equal(normalizeAnnotationKey("ai"), "ai");
  assert.equal(normalizeAnnotationKey("red"), null);
  assert.equal(normalizeAnnotationKey(null), null);
});

test("readAnnotationKeys returns dimension order without duplicates", () => {
  const html = '<p><span data-annotation="ai">a</span> <span data-annotation="sdg">b</span> <span data-annotation="ai">c</span></p>';
  assert.deepEqual(readAnnotationKeys(html), ["sdg", "ai"]);
  assert.deepEqual(readAnnotationKeys("<p>plain</p>"), []);
  assert.deepEqual(readAnnotationKeys(""), []);
  assert.deepEqual(readAnnotationKeys(`<span data-annotation="red">x</span>`), [], "unknown values are not dimensions");
  // The legacy SDG footer attribute is a different layer and never counts.
  assert.deepEqual(readAnnotationKeys('<p data-sdg-focus="true">SDG Focus</p>'), []);
  // Same reading rules as html-parse.js: the attribute name is case-insensitive
  // and the value is trimmed + lowercased before it is validated.
  assert.deepEqual(readAnnotationKeys('<span DATA-ANNOTATION="gad">x</span>'), ["gad"]);
  assert.deepEqual(readAnnotationKeys('<span data-annotation=" sdg ">x</span>'), ["sdg"]);
  assert.deepEqual(readAnnotationKeys('<span data-annotation="AI">x</span>'), ["ai"]);
  assert.deepEqual(readAnnotationKeys('<span data-annotation="  ">x</span>'), []);
});

test("computeAnnotationCoverage reports keys, unmarked dimensions and content", () => {
  const contents = {
    course_description: '<p>Some <span data-annotation="sdg">text</span></p>',
    loop: [{ cell: '<p><span data-annotation="gad">row</span></p>' }],
  };
  assert.deepEqual(computeAnnotationCoverage(contents), {
    keys: ["sdg", "gad"],
    unmarked: ["ai"],
    counts: { sdg: 1, gad: 1, ai: 0 },
    orphans: {},
    hasContent: true,
  });

  const unmarked = computeAnnotationCoverage({ a: "<p>plain text</p>" });
  assert.deepEqual(unmarked.keys, []);
  assert.deepEqual(unmarked.unmarked, ["sdg", "gad", "ai"]);
  assert.equal(unmarked.hasContent, true);

  // Counts are per mark, not per field, and never leak into the other dimensions.
  const counted = computeAnnotationCoverage({
    a: '<p><span data-annotation="ai">x</span> and <span data-annotation="AI">y</span></p>',
    b: [{ c: '<p><span data-annotation=" sdg ">z</span></p>' }],
  });
  assert.deepEqual(counted.counts, { sdg: 1, gad: 0, ai: 2 });

  // A mark can outlive its dimension: with only the three built-ins in scope, a
  // stored custom key is reported as an orphan instead of vanishing from the
  // totals. The in-scope counts stay untouched.
  const orphaned = computeAnnotationCoverage(
    {
      a: '<p><span data-annotation="sdg">kept</span> and <span data-annotation="dei">orphan</span></p>',
      b: '<p><span data-annotation="dei">second orphan</span></p>',
    },
    [{ key: "sdg" }, { key: "gad" }, { key: "ai" }],
  );
  assert.deepEqual(orphaned.counts, { sdg: 1, gad: 0, ai: 0 });
  assert.deepEqual(orphaned.orphans, { dei: 2 });
  assert.deepEqual(orphaned.keys, ["sdg"]);
  assert.deepEqual(orphaned.unmarked, ["gad", "ai"]);
  // Every stored mark is still accounted for: in-scope counts plus orphans.
  const storedTotal =
    Object.values(orphaned.counts).reduce((sum, count) => sum + count, 0) +
    Object.values(orphaned.orphans).reduce((sum, count) => sum + count, 0);
  assert.equal(storedTotal, 3);
  assert.deepEqual(computeAnnotationCoverage({ a: "<p>plain</p>" }).orphans, {});

  // A key can be a prototype name: "constructor" must count once, in scope when
  // it is configured and as an orphan when it is not. `key in counts` would see
  // the inherited member and drop the mark from every total.
  const prototypeHtml = '<p><span data-annotation="constructor">x</span></p>';
  assert.equal(
    countAnnotations(prototypeHtml, [{ key: "constructor" }]).constructor,
    1,
    "the helper counts a prototype-named key",
  );
  const prototypeInScope = computeAnnotationCoverage({ a: prototypeHtml }, [{ key: "constructor" }]);
  assert.equal(prototypeInScope.counts.constructor, 1);
  assert.deepEqual(prototypeInScope.keys, ["constructor"]);
  assert.deepEqual(prototypeInScope.orphans, {});
  const prototypeOrphan = computeAnnotationCoverage({ a: prototypeHtml }, [{ key: "sdg" }]);
  assert.deepEqual(prototypeOrphan.counts, { sdg: 0 });
  assert.deepEqual(prototypeOrphan.orphans, { constructor: 1 });
  assert.equal(
    Object.values(prototypeOrphan.orphans).reduce((sum, count) => sum + count, 0) +
      Object.values(prototypeOrphan.counts).reduce((sum, count) => sum + count, 0),
    1,
    "the mark is counted exactly once",
  );

  const empty = computeAnnotationCoverage({ a: "<p></p>", b: "", c: null });
  assert.equal(empty.hasContent, false, "markup alone is not readable content");
  // A zero-width space is not content: an "empty" description must stay empty.
  assert.equal(computeAnnotationCoverage({ a: "<p>\u200b</p>" }).hasContent, false);
  assert.equal(computeAnnotationCoverage({ a: "<p>&nbsp;\u200b\u200d\ufeff</p>" }).hasContent, false);
  // Numeric entities are decoded before the emptiness test, decimal and hex.
  assert.equal(computeAnnotationCoverage({ a: "<p>&#8203;</p>" }).hasContent, false);
  assert.equal(computeAnnotationCoverage({ a: "<p>&#x200b;</p>" }).hasContent, false);
  assert.equal(computeAnnotationCoverage({ a: "<p>&#8203;text</p>" }).hasContent, true);
  assert.deepEqual(empty.unmarked, ["sdg", "gad", "ai"]);
  assert.equal(computeAnnotationCoverage(null).hasContent, false);
  // Private row metadata is not readable content.
  const metadataOnly = computeAnnotationCoverage({ loop: [{ _rowId: "row-1", _sdgIds: '["sdg4"]' }] });
  assert.equal(metadataOnly.hasContent, false, "row metadata alone is an empty document");
});
