"use strict";

// Phase 1 renderer contract (plan fluid-canyon-gannet): every fill failure is
// an error, never a silent skip. Script-level assertions check the pure JSON
// argument builders and the shipped static builder programs; engine assertions
// run the real binary on the tracked fixture and skip cleanly when it is
// unavailable.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");

// Same bootstrap as server.js: engine assertions must run against the app's
// real Document Builder binary (DOCBUILDER_PATH from .env), not the older
// /usr/bin default with its different CreateTable argument order.
const { config } = require("dotenv");
config({ path: path.join(__dirname, "..", ".env") });

const { AppError } = require("../src/shared/utils/AppError");
const { validateTemplateData } = require("../src/modules/templates/structure/validator");
const { structureFingerprint } = require("../src/modules/templates/structure/fingerprint");
const { parseHtmlToRuns } = require("../src/modules/templates/builder/html-parse");
const {
  buildFillArgument,
  buildDocumentWithDocbuilder,
} = require("../src/modules/templates/builder/docbuilder");

// The static fill program is the other half of the contract: it names the
// markers Node maps to 409s, so tests check the shipped file, not generated text.
const FILL_SCRIPT_SOURCE = fs.readFileSync(
  path.join(__dirname, "..", "src", "modules", "templates", "builder", "scripts", "fill-document.script.js"),
  "utf8",
);
const {
  buildSlotManifest,
  buildCompilerArgument,
  compileTemplateDocument,
} = require("../src/modules/templates/builder/template-compiler");
const { neutralizeTableConditionalBold } = require("../src/shared/utils/docx-table-plain");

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

test("fill plan carries every slot tag; the static script throws on missing tags and scans leftovers", () => {
  const argument = buildFillArgument("/tmp/t.docx", "/tmp/o.docx", {
    slots: {
      scalars: [{ name: "title", tag: "s__title", type: "inlineText" }],
      loops: [{ name: "outline", tag: "s__loop_outline", fields: [{ name: "week", cellIndex: 0 }] }],
    },
    data: { title: "T", outline: [{ week: "1" }] },
  });

  assert.equal(argument.scalars[0].tag, "s__title", "scalar tag ships in the plan");
  assert.equal(argument.loops[0].tag, "s__loop_outline", "loop tag ships in the plan");
  assert.ok(FILL_SCRIPT_SOURCE.includes('"MISSING_SLOT:" + scalar.tag'), "scalar missing-tag throw carries the tag");
  assert.ok(FILL_SCRIPT_SOURCE.includes('"MISSING_SLOT:" + loop.tag'), "loop missing-tag throw carries the tag");
  assert.ok(FILL_SCRIPT_SOURCE.includes("LEFTOVER_TOKENS:"), "leftover token scan is in the static script");
});

test("loop data of the wrong type is a 400 at plan-build time, not a silent skip", () => {
  assert.throws(
    () =>
      buildFillArgument("/tmp/t.docx", "/tmp/o.docx", {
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
      buildFillArgument("/tmp/t.docx", "/tmp/o.docx", {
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

  const argument = buildFillArgument("/tmp/t.docx", "/tmp/o.docx", {
    slots: { scalars: [{ name: "reviewed_by", tag: "s__reviewed_by", type: "inlineText", richText: true }], loops: [] },
    data: {},
    lockedFields: {
      reviewed_by: '<p style="text-align:left"><strong>N</strong></p><p>Chair</p>',
    },
  });
  assert.equal(argument.scalars[0].kind, "inline");
  assert.deepEqual(
    argument.scalars[0].runs.map((r) => r.text),
    ["N", "\n", "Chair"],
  );
  assert.ok(!JSON.stringify(argument).includes("<p style"), "raw editor markup never reaches the fill plan");
});

test("signature exports preserve plain text without forced bold", () => {
  const argument = buildFillArgument("/tmp/t.docx", "/tmp/o.docx", {
    slots: {
      scalars: [
        { name: "reviewed_by", binding: "program_chair_name", tag: "s__reviewed_by", type: "inlineText" },
        { name: "program_chair_designation", binding: "program_chair_designation", tag: "s__program_chair_designation", type: "inlineText" },
        { name: "prepared_by", binding: "sign_off", tag: "s__prepared_by", type: "inlineText" },
      ],
      loops: [],
    },
    data: {
      reviewed_by: "Chair Name",
      program_chair_designation: "Program Chair",
      prepared_by: "Instructor Name\nInstructor",
    },
  });

  assert.deepEqual(argument.scalars[0].runs, [{ text: "Chair Name" }]);
  assert.deepEqual(argument.scalars[1].runs, [{ text: "Program Chair" }]);
  assert.deepEqual(argument.scalars[2].runs, [{ text: "Instructor Name\nInstructor" }]);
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
  const argument = buildCompilerArgument("/tmp/src.docx", "/tmp/out.docx", buildSlotManifest(classification));

  assert.equal(argument.paragraphScalars.length, 1, "the three variables share a single grouping");
  const group = argument.paragraphScalars[0];
  assert.equal(group.mode, "tabular");
  assert.equal(group.targetKind, "block");
  assert.equal(group.targetIndex, 6, "block ids are 1-based, builder indices 0-based");
  assert.deepEqual(group.cellSlots, [
    { cellIndex: 0, tag: "s__prepared_by" },
    { cellIndex: 1, tag: "s__reviewed_by" },
    { cellIndex: 2, tag: "s__approved_by" },
  ]);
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
  const argument = buildFillArgument("/tmp/t.docx", "/tmp/o.docx", {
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
  const row = argument.loops[0].rows[0];
  assert.equal(
    row.cells.find((c) => c.colIdx === 1).paragraphs[0].runs[0].text,
    "",
    "aliased value no longer leaks into the wrong column",
  );
  assert.ok(!JSON.stringify(argument).includes("aliased"), "unknown row keys never reach the fill plan");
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

// ---------------------------------------------------------------------------
// Tabular lane on real fixtures: the paragraph-cell compile must own every
// authored character - hyperlinked emails inside the cut, the wrapped-off
// overflow paragraph - while keeping labels and tab parking intact.
// ---------------------------------------------------------------------------

function paragraphContaining(xml, needle) {
  const at = xml.indexOf(needle);
  assert.ok(at >= 0, `compiled document must contain ${needle}`);
  const pStart = Math.max(xml.lastIndexOf("<w:p ", at), xml.lastIndexOf("<w:p>", at));
  const pEnd = xml.indexOf("</w:p>", at);
  return xml.slice(pStart, pEnd);
}

test("engine: IT-316 email row compile drops the hyperlinks and the overflow paragraph", { skip: engineSkip }, async () => {
  // stbl_1 row 7 / body 21 is "INSTRUCTOR'S E-MAIL ADDRESS\t: <3 hyperlinked
  // emails>", whose cell content wraps into body paragraph 22.
  const outPath = path.join(os.tmpdir(), "contract-it316-email.compiled.docx");
  const classification = {
    variables: [
      {
        name: "instructor_email",
        source: { blockId: "stbl_1", rowIndex: 7, cellIndex: 1, bodyIndex: 21, continuationBodyIndices: [22] },
      },
    ],
    loops: [],
  };
  await compileTemplateDocument(path.join(__dirname, "fixtures", "it316.docx"), outPath, classification);
  const xml = new AdmZip(outPath).readAsText("word/document.xml");
  assert.ok(
    !/jobalbuena|ianbenitez|vincentcortez/.test(xml),
    "no author email survives anywhere: the cell cut and the guarded continuation delete own it all",
  );
  const para = paragraphContaining(xml, 'w:val="s__instructor_email"');
  assert.ok(!para.includes("<w:hyperlink"), "the slot paragraph is plain text - hyperlinks inside the cut are dropped");
  assert.ok(para.includes("E-MAIL"), "the authored label column survives");
  assert.ok(para.includes("<w:tab/>"), "the tab that parks the value on its stop survives the rebuild");
});

test("engine: IT-4113 signature label with no value cell inserts the token without eating the next columns", { skip: engineSkip }, async () => {
  // body 86 is the one-line grid "Prepared:\tReviewed:\tApproved:".
  const outPath = path.join(os.tmpdir(), "contract-it4113-signature.compiled.docx");
  const classification = {
    variables: [
      { name: "prepared_by", source: { blockId: "p_49", cellIndex: 0, bodyIndex: 86 } },
    ],
    loops: [],
  };
  await compileTemplateDocument(path.join(__dirname, "fixtures", "it4113.docx"), outPath, classification);
  const xml = new AdmZip(outPath).readAsText("word/document.xml");
  const para = paragraphContaining(xml, 'w:val="s__prepared_by"');
  assert.ok(/Prepared:[\s\S]*\{\{s__prepared_by\}\}/.test(para), "the token lands right after the kept label");
  assert.ok(para.includes("Reviewed:") && para.includes("Approved:"), "the untouched label columns survive");
});

// ---------------------------------------------------------------------------
// Table-style conditional bold neutralization on a real filled document:
// the it4113 fixture styles (GridTable4-Accent1, LightList) bold firstRow /
// firstCol / lastRow / lastCol via tblStylePr, so x2t renders unfilled and
// filled cells bold even though no run carries <w:b>. The generator-side
// utility must stamp explicit non-bold on every plain run without touching
// authored bold, and must be idempotent.
// ---------------------------------------------------------------------------

function topLevelTableSlices(xml) {
  const slices = [];
  const stack = [];
  const re = /<w:tbl(?:\s[^>]*)?>|<\/w:tbl>/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[0] === "</w:tbl>") {
      const start = stack.pop();
      if (stack.length === 0) slices.push(xml.slice(start, m.index + m[0].length));
    } else {
      stack.push(m.index);
    }
  }
  return slices;
}

function conditionalBoldStyleIds(stylesXml) {
  const ids = new Set();
  for (const match of stylesXml.matchAll(/<w:style w:type="table"[^>]*w:styleId="([^"]+)"([\s\S]*?)<\/w:style>/g)) {
    const [, id, block] = match;
    for (const type of ["firstRow", "firstCol", "lastRow", "lastCol"]) {
      const pr = new RegExp(
        `<w:tblStylePr w:type="${type}"[\\s\\S]*?</w:tblStylePr>`,
      ).exec(block);
      if (pr && /<w:b(?=[\s\/>])(?![^>]*w:val="(?:false|0|none)")/.test(pr[0])) {
        ids.add(id);
        break;
      }
    }
  }
  return ids;
}

test("engine: filled fixture gains explicit non-bold in conditional-bold tables, authored bold survives", { skip: engineSkip }, async () => {
  const { outPath, manifest } = await compileFixtureForTest(["title", "code"]);
  const { buffer } = await buildDocumentWithDocbuilder(outPath, { title: "BOLDPROBE TITLE", code: "BOLDPROBE CODE" }, {
    slots: manifest.slots,
  });

  const before = new AdmZip(buffer).readAsText("word/document.xml");
  const processed = new AdmZip(neutralizeTableConditionalBold(buffer));
  const after = processed.readAsText("word/document.xml");
  const styleIds = conditionalBoldStyleIds(processed.readAsText("word/styles.xml"));

  const targeted = topLevelTableSlices(after).filter((tbl) => {
    const style = /<w:tblStyle w:val="([^"]+)"/.exec(tbl);
    const look = /<w:tblLook[^>]*\/>/.exec(tbl);
    return (
      style && styleIds.has(style[1]) &&
      look && /w:firstRow="1"|w:firstColumn="1"|w:lastRow="1"|w:lastColumn="1"/.test(look[0])
    );
  });
  assert.ok(targeted.length > 0, "the fixture must actually carry a conditional-bold table under an active tblLook");

  let stamped = 0;
  for (const tbl of targeted) {
    for (const run of tbl.matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)) {
      assert.ok(/<w:b(?=[\s\/>])/.test(run[1]), `every run in a conditional-bold table ends up explicit: ${run[1].slice(0, 80)}`);
      if (/<w:b w:val="false"\/>/.test(run[1])) stamped += 1;
    }
  }
  assert.ok(stamped > 0, "plain runs gained the explicit non-bold stamp");

  const boldTrue = (s) => (s.match(/<w:b(?=[\s\/>])(?![^>]*w:val="(?:false|0|none)")[^>]*\/>/g) || []).length;
  assert.equal(boldTrue(after), boldTrue(before), "authored explicit bold count is unchanged across the document");

  const reprocessed = new AdmZip(neutralizeTableConditionalBold(processed.toBuffer())).readAsText("word/document.xml");
  assert.equal(reprocessed, after, "applying the utility twice is a no-op");
});
