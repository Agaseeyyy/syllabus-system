"use strict";

// Phase 1 renderer contract (plan fluid-canyon-gannet): every fill failure is
// an error, never a silent skip. Script-level assertions check the generated
// Document Builder source; engine assertions run the real binary on the
// tracked fixture and skip cleanly when it is unavailable.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");

const { AppError } = require("../src/shared/utils/AppError");
const { validateTemplateData } = require("../src/modules/templates/structure/validator");
const { structureFingerprint } = require("../src/modules/templates/structure/fingerprint");
const { parseHtmlToRuns } = require("../src/modules/templates/builder/html-parse");
const {
  buildDeclarativeDocbuilderScript,
  buildDocumentWithDocbuilder,
} = require("../src/modules/templates/builder/docbuilder");
const {
  buildSlotManifest,
  buildCompilerScript,
  compileTemplateDocument,
} = require("../src/modules/templates/builder/template-compiler");

const DOCBUILDER_PATH = process.env.DOCBUILDER_PATH || "/usr/bin/onlyoffice-documentbuilder";
const hasEngine = fs.existsSync(DOCBUILDER_PATH);
const engineSkip = hasEngine ? false : "onlyoffice-documentbuilder binary not available";

function structureFixture() {
  return {
    variables: [
      { name: "course_title" },
      { name: "dept_head", locked: true },
    ],
    loops: [
      {
        name: "outline",
        fields: [
          { name: "week" },
          { name: "content", richText: true },
        ],
      },
    ],
  };
}

test("validateTemplateData rejects missing keys, wrong shapes, and absent loop data", () => {
  const structure = structureFixture();

  assert.throws(
    () => validateTemplateData(structure, { outline: [{ week: "1", content: "x" }] }),
    (e) => e instanceof AppError && e.status === 400 && /Missing required variable: course_title/.test(e.message),
  );

  assert.throws(
    () => validateTemplateData(structure, { course_title: { nested: true }, outline: [] }),
    /must be a string or number/,
  );

  // Missing loop data used to be silently coerced to []; the contract says 400.
  assert.throws(
    () => validateTemplateData(structure, { course_title: "T" }),
    /Missing required loop data: outline/,
  );

  assert.throws(
    () => validateTemplateData(structure, { course_title: "T", outline: "nope" }),
    /should be an array/,
  );

  assert.throws(
    () => validateTemplateData(structure, { course_title: "T", outline: [{ week: "1" }] }),
    /Missing required field 'content' in loop 'outline' at index 0/,
  );
});

test("declarative fill script names every slot in its missing-tag throws and scans leftovers", () => {
  const script = buildDeclarativeDocbuilderScript("/tmp/t.docx", "/tmp/o.docx", {
    slots: {
      scalars: [{ name: "title", tag: "s__title", type: "inlineText" }],
      loops: [{ name: "outline", tag: "s__loop_outline", fields: [{ name: "week", cellIndex: 0 }] }],
    },
    data: { title: "T", outline: [{ week: "1" }] },
  });

  assert.ok(script.includes('MISSING_SLOT:s__title"'), "scalar missing-tag throw carries the tag");
  assert.ok(script.includes('MISSING_SLOT:s__loop_outline"'), "loop missing-tag throw carries the tag");
  assert.ok(script.includes("LEFTOVER_TOKENS:"), "leftover token scan is emitted");
});

test("loop data of the wrong type is a 400 at script-build time, not a silent skip", () => {
  assert.throws(
    () =>
      buildDeclarativeDocbuilderScript("/tmp/t.docx", "/tmp/o.docx", {
        slots: {
          scalars: [],
          loops: [{ name: "outline", tag: "s__loop_outline", fields: [{ name: "week", cellIndex: 0 }] }],
        },
        data: { outline: "nope" },
      }),
    (e) => e instanceof AppError && e.status === 400 && /must be an array/.test(e.message),
  );
});

test("unsupported markup in a rich-text value is a 400, not a silent drop", () => {
  assert.throws(
    () =>
      buildDeclarativeDocbuilderScript("/tmp/t.docx", "/tmp/o.docx", {
        slots: { scalars: [{ name: "x", tag: "s__x", type: "inlineText", richText: true }], loops: [] },
        data: { x: '<img src="evil.png"/>' },
      }),
    (e) => e instanceof AppError && e.status === 400 && /unsupported markup <img>/.test(e.message),
  );
});

test("editor <p>-wrapped locked values parse into line-broken runs, not stripped markup", () => {
  const runs = parseHtmlToRuns(
    '<p style="text-align:left"><strong>FREDDIE B. PRIANES, MIT</strong></p><p style="text-align:left">Program Chair, BSIT</p>',
  );
  assert.deepEqual(
    runs.map((r) => r.text),
    ["FREDDIE B. PRIANES, MIT", "\n", "Program Chair, BSIT"],
  );

  const script = buildDeclarativeDocbuilderScript("/tmp/t.docx", "/tmp/o.docx", {
    slots: { scalars: [{ name: "reviewed_by", tag: "s__reviewed_by", type: "inlineText", richText: true }], loops: [] },
    data: {},
    lockedFields: {
      reviewed_by: '<p style="text-align:left"><strong>N</strong></p><p>Chair</p>',
    },
  });
  const embedded = script.match(/var runs = (\[[^\n]*\]);/);
  assert.ok(embedded, "runs array is embedded in the fill script");
  assert.deepEqual(
    JSON.parse(embedded[1]).map((r) => r.text),
    ["N", "\n", "Chair"],
  );
  assert.ok(!script.includes("<p style"), "raw editor markup never reaches the script");
});

test("multiple post-tab variables on one line compile to one tabular tagging call", () => {
  const classification = {
    variables: [
      { name: "prepared_by", source: { blockId: "p_7", cellIndex: 0 } },
      { name: "reviewed_by", source: { blockId: "p_7", cellIndex: 1 } },
      { name: "approved_by", source: { blockId: "p_7", cellIndex: 2 } },
    ],
    loops: [],
  };
  const script = buildCompilerScript("/tmp/src.docx", "/tmp/out.docx", buildSlotManifest(classification));

  const calls = script.match(/tagParagraphTabular\(p, \[/g) || [];
  assert.equal(calls.length, 1, "the three variables share a single grouping call");
  assert.ok(script.includes('"tag":"s__prepared_by"'));
  assert.ok(script.includes('"tag":"s__reviewed_by"'));
  assert.ok(script.includes('"tag":"s__approved_by"'));
});

test("structureFingerprint ignores compile-output keys and tracks mapping drift", () => {
  const base = { variables: [{ name: "a", source: { blockId: "p_1" } }], loops: [] };
  const sameButReordered = { loops: [], variables: [{ source: { blockId: "p_1" }, name: "a" }] };
  assert.equal(structureFingerprint(base), structureFingerprint(sameButReordered));

  const withMeta = {
    ...base,
    slots: { scalars: [], loops: [] },
    compiled: true,
    compiledFrom: "ignored",
  };
  assert.equal(structureFingerprint(base), structureFingerprint(withMeta));

  const drifted = { variables: [{ name: "a", source: { blockId: "p_2" } }], loops: [] };
  assert.notEqual(structureFingerprint(base), structureFingerprint(drifted));
});

test("fill values are consumed by exact slot name — no silent blanks", () => {
  const script = buildDeclarativeDocbuilderScript("/tmp/t.docx", "/tmp/o.docx", {
    slots: {
      scalars: [],
      loops: [
        {
          name: "outline",
          tag: "s__loop_outline",
          fields: [
            { name: "week", cellIndex: 0 },
            { name: "course_content", cellIndex: 1 },
          ],
        },
      ],
    },
    // A row using the old alias ("topics") instead of the contract name must
    // render an empty cell, not silently satisfy course_content.
    data: { outline: [{ week: "1", topics: "aliased" }] },
  });
  assert.ok(script.includes('"text":""'), "aliased value no longer leaks into the wrong column");
  assert.ok(!script.includes("aliased"), "unknown row keys are never read by the fill script");
});

// ---------------------------------------------------------------------------
// Engine end-to-end: compile the tracked fixture, then attack the artifact.
// ---------------------------------------------------------------------------

const FIXTURE = path.join(__dirname, "fixtures", "it4113.docx");

async function compileFixtureForTest(taggedVars) {
  const outPath = path.join(os.tmpdir(), `contract-${taggedVars.join("+")}.compiled.docx`);
  const classification = {
    variables: taggedVars.map((name, i) => ({ name, source: { blockId: `p_${i + 1}` } })),
    loops: [],
  };
  const { manifest } = await compileTemplateDocument(FIXTURE, outPath, classification);
  return { outPath, manifest };
}

function tamperCompiledDocx(compiledPath, mutateXml) {
  const zip = new AdmZip(compiledPath);
  const entry = zip.getEntry("word/document.xml");
  const xml = zip.readAsText(entry);
  zip.updateFile(entry, Buffer.from(mutateXml(xml), "utf8"));
  const tamperedPath = compiledPath.replace(/\.docx$/, ".tampered.docx");
  zip.writeZip(tamperedPath);
  return tamperedPath;
}

test("engine: compile + fill of the fixture leaves zero unfilled tokens", { skip: engineSkip }, async () => {
  const { outPath, manifest } = await compileFixtureForTest(["title", "code"]);
  const { buffer } = await buildDocumentWithDocbuilder(outPath, { title: "IT 4113 SPECIAL TOPICS", code: "IT4113" }, {
    slots: manifest.slots,
  });
  const xml = new AdmZip(buffer).readAsText("word/document.xml");
  assert.ok(xml.includes("IT 4113 SPECIAL TOPICS"));
  assert.ok(xml.includes("IT4113"));
  assert.equal(xml.match(/\{\{s__[a-z0-9_]*\}\}/g), null, "no leftover tokens in the filled document");
});

test("engine: a renamed SDT tag aborts the fill naming the slot (409)", { skip: engineSkip }, async () => {
  const { outPath, manifest } = await compileFixtureForTest(["tamptitle"]);
  const tampered = tamperCompiledDocx(outPath, (xml) => xml.replace('w:val="s__tamptitle"', 'w:val="s__renamed"'));
  await assert.rejects(
    () => buildDocumentWithDocbuilder(tampered, { tamptitle: "X" }, { slots: manifest.slots }),
    (e) => e instanceof AppError && e.status === 409 && /missing slot "s__tamptitle"/.test(e.message),
  );
});

test("engine: a stale unfilled token in the document aborts the export (409)", { skip: engineSkip }, async () => {
  const { outPath, manifest } = await compileFixtureForTest(["ghostbase"]);
  const tampered = tamperCompiledDocx(outPath, (xml) =>
    xml.replace(
      "</w:body>",
      '<w:p><w:r><w:t xml:space="preserve">{{s__ghost}}</w:t></w:r></w:p></w:body>',
    ),
  );
  await assert.rejects(
    () => buildDocumentWithDocbuilder(tampered, { ghostbase: "X" }, { slots: manifest.slots }),
    (e) => e instanceof AppError && e.status === 409 && /unfilled token\(s\): \{\{s__ghost\}\}/.test(e.message),
  );
});
