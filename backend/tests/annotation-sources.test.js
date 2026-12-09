const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");
// Stub pdf-parse before the module loads: no fixture PDFs, no binary in the repo.
const pdfPath = require.resolve("pdf-parse");
let pdfResult = { text: "Grounding text", numpages: 2 };
let pdfThrows = false;
require.cache[pdfPath] = {
  id: pdfPath, filename: pdfPath, loaded: true,
  exports: async () => {
    if (pdfThrows) throw new Error("not a pdf");
    return pdfResult;
  },
};

const { extractPdfSource, fetchUrlSource } = require(path.join(SRC, "modules/annotations/sources"));

test("a text PDF is stored as an extracted snapshot with a sha256", async () => {
  pdfResult = { text: "  Line one\nLine   two ", numpages: 2 };
  const source = await extractPdfSource({ buffer: Buffer.from("%PDF-1.4 fake"), filename: "policy.pdf" });
  assert.equal(source.kind, "pdf");
  assert.equal(source.filename, "policy.pdf");
  assert.equal(source.state, "ready");
  assert.equal(source.text, "Line one Line two");
  assert.equal(source.sha256.length, 64);
  assert.match(source.fetchedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal("buffer" in source, false, "the binary is never stored");
});

test("a PDF with no selectable text is rejected with a field message", async () => {
  pdfResult = { text: "   \n\t ", numpages: 1 };
  await assert.rejects(
    () => extractPdfSource({ buffer: Buffer.from("%PDF-1.4"), filename: "scan.pdf" }),
    error => {
      assert.match(error.message, /no selectable text/);
      assert.deepEqual(error.fieldErrors, [{ path: "sources.file", message: error.message }]);
      return true;
    },
  );
});

test("page and size caps are enforced", async () => {
  pdfResult = { text: "text", numpages: 201 };
  await assert.rejects(() => extractPdfSource({ buffer: Buffer.from("%PDF-1.4"), filename: "big.pdf" }), /at most 200 pages/);

  pdfResult = { text: "text", numpages: 1 };
  await assert.rejects(
    () => extractPdfSource({ buffer: Buffer.alloc(20 * 1024 * 1024 + 1), filename: "huge.pdf" }),
    /larger than 20 MB/,
  );

  pdfThrows = true;
  await assert.rejects(() => extractPdfSource({ buffer: Buffer.from("nope"), filename: "x.pdf" }), /could not be read as a PDF/);
  pdfThrows = false;
});

test("a URL snapshot is stored, and a fetch failure saves it as pending", async () => {
  const lookup = async () => [{ address: "93.184.216.34", family: 4 }];

  const ready = await fetchUrlSource("https://example.edu/policy", {
    lookup,
    request: async () => ({ status: 200, headers: {}, body: "<html><body><p>Gender &amp; development policy</p></body></html>" }),
  });
  assert.equal(ready.state, "ready");
  assert.match(ready.text, /Gender & development policy/);

  const pending = await fetchUrlSource("https://example.edu/slow", {
    lookup,
    request: async () => { throw new Error("timeout"); },
  });
  assert.equal(pending.state, "pending");
  assert.equal(pending.text, "");
  assert.match(pending.message, /pending/);
});
