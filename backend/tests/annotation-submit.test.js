const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");

function stubModule(relativePath, exports) {
  const resolved = require.resolve(path.join(SRC, relativePath));
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports,
    children: [],
    paths: [],
  };
  return resolved;
}

// ── the derivation itself can never throw ──────────────────────────────────
// Captured before the controller stub below swaps the module in require.cache.
const realApproval = require(path.join(SRC, "modules/syllabus/services/approval.service"));

test("readAnnotationCoverage reports coverage and never throws", () => {
  const { readAnnotationCoverage } = realApproval;

  assert.deepEqual(
    readAnnotationCoverage({ contents: { topics: '<p><span data-annotation="sdg">x</span></p>' } }),
    { keys: ["sdg"], unmarked: ["gad", "ai"], counts: { sdg: 1, gad: 0, ai: 0 }, hasContent: true },
  );
  assert.deepEqual(readAnnotationCoverage({ contents: null }), {
    keys: [],
    unmarked: ["sdg", "gad", "ai"],
    counts: { sdg: 0, gad: 0, ai: 0 },
    hasContent: false,
  });
  assert.doesNotThrow(() => readAnnotationCoverage(undefined), "a missing syllabus is not fatal");

  // A contents payload that explodes while being read degrades to null: the
  // submit response must never inherit an exception from an advisory field.
  const hostile = {
    contents: {
      visible: '<p>text</p>',
      get boom() {
        throw new Error("unreadable contents");
      },
    },
  };
  assert.equal(readAnnotationCoverage(hostile), null);
});

// ── the controller survives any failure in the advisory call ───────────────
const ROW = { id: "syl-1", status: "PENDING", contents: { topics: "<p>x</p>" } };
const COVERAGE = { keys: ["sdg"], unmarked: ["gad", "ai"], hasContent: true };
let coverageImpl = () => COVERAGE;

stubModule("modules/syllabus/services/approval.service.js", {
  submitForReview: async () => ROW,
  readAnnotationCoverage: (syllabus) => coverageImpl(syllabus),
});
stubModule("modules/notifications/index.js", { notifySyllabusEvent: () => {} });

function invokeSubmit() {
  const controller = require(path.join(SRC, "modules/syllabus/syllabus.controller"));
  return new Promise((resolve, reject) => {
    const captured = { payload: null, nextError: null };
    const res = {
      json(payload) {
        captured.payload = payload;
        resolve(captured);
      },
      setHeader() {},
      end() {
        resolve(captured);
      },
      send() {
        resolve(captured);
      },
    };
    controller.submitSyllabus(
      { params: { id: "syl-1" }, user: { id: "user-1" }, body: {} },
      res,
      (err) => {
        captured.nextError = err;
        resolve(captured);
      },
    );
    setImmediate(() => reject(new Error("submitSyllabus never responded")));
  });
}

test("a throwing coverage call cannot turn a committed submit into an error", async () => {
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    coverageImpl = () => {
      throw new Error("coverage blew up");
    };
    const { payload, nextError } = await invokeSubmit();
    assert.equal(nextError, null, "next() must not receive an error");
    assert.ok(payload, "the controller still answers");
    assert.equal(payload.resources, ROW);
    assert.equal(
      "annotationCoverage" in payload,
      false,
      "the advisory field is dropped rather than failing the response",
    );
  } finally {
    console.error = originalConsoleError;
    coverageImpl = () => COVERAGE;
  }
});

test("a successful submit still carries the coverage for the warning", async () => {
  coverageImpl = () => COVERAGE;
  const { payload, nextError } = await invokeSubmit();
  assert.equal(nextError, null);
  assert.deepEqual(payload.annotationCoverage, COVERAGE);
});
