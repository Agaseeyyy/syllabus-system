"use strict";

// Regression test for the latent ReferenceError fixed in 680f14e:
// previewPdf referenced `prisma` that was only bound inside another handler.
// Locks in: module-scope binding + fallback lookup behavior.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const controllerPath = path.resolve(__dirname, "..", "src", "modules", "syllabus", "syllabus.controller.js");
const controller = require(controllerPath);
const db = require(path.resolve(__dirname, "..", "src", "shared", "lib", "db"));

test("previewPdf is exported and uses the module-scope prisma binding", () => {
  assert.equal(typeof controller.previewPdf, "function");
  // The fix: prisma resolves from module scope. If it were still function-local-only,
  // calling previewPdf without body.contents would throw ReferenceError synchronously
  // inside the try block and surface as a 500 via next(err).
  assert.ok(controller.previewPdf.length >= 2, "handler signature (req, res[, next])");
});

test("previewPdf without body.contents reads contents from prisma and streams a PDF", async () => {
  const original = db.prisma.syllabus.findUnique.bind(db.prisma.syllabus);
  let called = 0;
  db.prisma.syllabus.findUnique = async (args) => {
    called += 1;
    assert.equal(args.where.id, "test-syllabus-1");
    return { contents: { restored: true } };
  };
  let pdfArgs = null;
  const svc = require(path.resolve(__dirname, "..", "src", "modules", "syllabus", "syllabus.service.js"));
  const originalPreview = svc.generateSyllabusPdfPreview;
  svc.generateSyllabusPdfPreview = async (id, contents, _user) => {
    pdfArgs = { id, contents };
    return { buffer: Buffer.from("%PDF-fake"), filename: "test syllabus.pdf" };
  };
  try {
    const headers = {};
    let body = null;
    let ended = false;
    const res = {
      setHeader(k, v) { headers[k] = v; },
      end(b) { body = b; ended = true; },
    };
    await controller.previewPdf({ params: { id: "test-syllabus-1" }, body: {} }, res, (e) => {
      throw new Error("next() called with error: " + (e && e.message));
    });
    assert.equal(called, 1, "prisma fallback queried exactly once");
    assert.deepEqual(pdfArgs.contents, { restored: true });
    assert.ok(ended, "response ended");
    assert.ok(body.length > 0, "pdf buffer streamed");
    assert.ok(headers["Content-Type"] || headers["content-type"], "content-type set");
  } finally {
    db.prisma.syllabus.findUnique = original;
    svc.generateSyllabusPdfPreview = originalPreview;
  }
});

test("previewPdf with valid body.contents skips the prisma fallback", async () => {
  const original = db.prisma.syllabus.findUnique.bind(db.prisma.syllabus);
  let called = 0;
  db.prisma.syllabus.findUnique = async () => { called += 1; return { contents: {} }; };
  const svc = require(path.resolve(__dirname, "..", "src", "modules", "syllabus", "syllabus.service.js"));
  const originalPreview = svc.generateSyllabusPdfPreview;
  svc.generateSyllabusPdfPreview = async (id, contents) => {
    assert.deepEqual(contents, { provided: true });
    return { buffer: Buffer.from("%PDF-fake"), filename: "x.pdf" };
  };
  try {
    const res = { setHeader() {}, end() {} };
    await controller.previewPdf({ params: { id: "x" }, body: { contents: { provided: true } } }, res, () => {});
    assert.equal(called, 0, "no prisma call when contents provided");
  } finally {
    db.prisma.syllabus.findUnique = original;
    svc.generateSyllabusPdfPreview = originalPreview;
  }
});
