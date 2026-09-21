"use strict";

// Layer 2 tests: the compiled-script helpers tagParagraphTabular/cellValueOffset
// run for real (extracted from the generated Document Builder script) against
// mock Api objects, pinning the structural cut rules: label preservation,
// value delegation, hyperlink dropping, zero-width insertion, and fail-loud
// coverage of opaque elements.
// Run: node --test tests/tabular-compiler-walk.test.js

const test = require("node:test");
const assert = require("node:assert/strict");

const { buildCompilerScript } = require("../src/modules/templates/builder/template-compiler");

function loadHelpers() {
  const script = buildCompilerScript("in.docx", "out.docx", {
    version: 1,
    slots: { scalars: [], loops: [] },
    removeBlocks: [],
    removeBodyIndices: [],
  });
  const start = script.indexOf("function tagParagraphInline");
  const end = script.indexOf("builder.SaveFile", start);
  assert.ok(start >= 0 && end > start, "helper block found in generated script");
  const helperSrc = script.slice(start, end);

  const Api = {
    CreateRun() {
      let text = "";
      let pr = null;
      const style = {};
      return {
        GetClassType: () => "run",
        AddText(s) { text += s; },
        GetText: () => text,
        SetTextPr(p) { pr = p; },
        GetTextPr: () => pr,
        SetBold(v) { style.bold = v; },
        SetItalic(v) { style.italic = v; },
        SetUnderline(v) { style.underline = v; },
        SetStrikeout(v) { style.strikeout = v; },
        SetDoubleStrikeout(v) { style.doubleStrikeout = v; },
        SetColor(r, g, b) { style.color = [r, g, b]; },
        _style: style,
      };
    },
    CreateInlineLvlSdt() {
      let tag = "";
      let child = null;
      return {
        GetClassType: () => "inlineLvlSdt",
        SetTag(t) { tag = t; },
        GetTag: () => tag,
        AddElement(el) { child = el; },
        GetElement: () => child,
        GetElementsCount: () => 1,
      };
    },
    CreateParagraph() {
      throw new Error("CreateParagraph must not run in these cases");
    },
  };
  // eslint-disable-next-line no-new-func -- exercising the exact generated helper source is the point
  return new Function("Api", `${helperSrc}\nreturn { tagParagraphTabular, cellValueOffset, isLabelCellText };`)(Api);
}

const { tagParagraphTabular } = loadHelpers();

const makeRun = (text, pr = null) => ({
  GetClassType: () => "run",
  GetText: () => text,
  GetTextPr: () => pr,
  _label: `run(${JSON.stringify(text)})`,
});
const makeHyperlink = (runs, label) => ({
  GetClassType: () => "hyperlink",
  GetElementsCount: () => runs.length,
  GetElement: (i) => runs[i],
  _label: label || "hyperlink",
});
const makeOpaque = (text, label) => ({
  GetClassType: () => label,
  GetText: () => text,
  GetTextPr: undefined,
  _label: `opaque(${label})`,
});

function makeParagraph(elements) {
  return {
    _els: elements.slice(),
    GetClassType: () => "paragraph",
    GetElementsCount() { return this._els.length; },
    GetElement(i) { return this._els[i]; },
    RemoveAllElements() { this._els = []; },
    AddElement(el) { this._els.push(el); },
  };
}

// Summarize the rebuilt paragraph as comparable tokens.
function shape(para) {
  return para._els.map((el) => {
    const ct = el.GetClassType();
    if (ct === "inlineLvlSdt") return { sdt: el.GetTag(), token: el.GetElement().GetText() };
    if (ct === "run") return { run: el.GetText(), rebuilt: el._label === undefined };
    return { verbatim: el._label };
  });
}

test("value cell ': a@b / c' with hyperlinked parts keeps the label and drops the links", () => {
  // Mirrors the it316 instructor-email row: label, tab+separator, then the
  // two authored emails each inside its own hyperlink.
  const r0 = makeRun("Email");
  const r1 = makeRun("\t: ");
  const h1 = makeHyperlink([makeRun("jobalbuena@x.edu")]);
  const r2 = makeRun(" / ");
  const h2 = makeHyperlink([makeRun("ianbenitez@x.edu")]);
  const p = makeParagraph([r0, r1, h1, r2, h2]);

  tagParagraphTabular(p, [{ cellIndex: 1, tag: "s__instructor_email" }]);

  assert.deepStrictEqual(shape(p), [
    { run: "Email", rebuilt: false },
    { run: "\t: ", rebuilt: false },
    { sdt: "s__instructor_email", token: "{{s__instructor_email}}" },
  ]);
});

test("the slot token keeps the source TextPr but has emphasis cleared", () => {
  const linkPr = { _hyperlinkStyle: true };
  const r0 = makeRun("Email");
  const r1 = makeRun("\t: ");
  const h1 = makeHyperlink([makeRun("jobalbuena@x.edu", linkPr)]);
  const p = makeParagraph([r0, r1, h1]);

  tagParagraphTabular(p, [{ cellIndex: 1, tag: "s__email" }]);

  const sdt = p._els.find((el) => el.GetClassType() === "inlineLvlSdt");
  const slotRun = sdt.GetElement();
  assert.strictEqual(slotRun.GetTextPr(), linkPr, "font/size ride along with the copied TextPr");
  assert.deepStrictEqual(slotRun._style, {
    bold: false,
    italic: false,
    underline: false,
    strikeout: false,
    doubleStrikeout: false,
    color: [0, 0, 0],
  });
});

test("a single run spanning label and value splits around the token", () => {
  const r0 = makeRun("Email\t: jobalbuena@x.edu");
  const p = makeParagraph([r0]);
  tagParagraphTabular(p, [{ cellIndex: 1, tag: "s__email" }]);
  assert.deepStrictEqual(shape(p), [
    { run: "Email\t: ", rebuilt: true },
    { sdt: "s__email", token: "{{s__email}}" },
  ]);
});

test("pure label cell delegates to the next value cell and keeps tab parking", () => {
  // Mirrors the rev-2 signature row: "Prepared by:" then a tab, then names.
  const r0 = makeRun("Prepared by:");
  const r1 = makeRun("\t");
  const r2 = makeRun("Jobalbuena, Benitez, Cortez");
  const p = makeParagraph([r0, r1, r2]);

  tagParagraphTabular(p, [{ cellIndex: 0, tag: "s__prepared_by" }]);

  assert.deepStrictEqual(shape(p), [
    { run: "Prepared by:", rebuilt: false },
    { run: "\t", rebuilt: false },
    { sdt: "s__prepared_by", token: "{{s__prepared_by}}" },
  ]);
});

test("a label with no value cell inserts the token at zero width after the label", () => {
  const r0 = makeRun("Prepared:");
  const p = makeParagraph([r0]);
  tagParagraphTabular(p, [{ cellIndex: 0, tag: "s__prepared" }]);
  assert.deepStrictEqual(shape(p), [
    { run: "Prepared:", rebuilt: false },
    { sdt: "s__prepared", token: "{{s__prepared}}" },
  ]);
});

test("intact hyperlinks survive verbatim; only link text inside the cut is dropped", () => {
  const r0 = makeRun("Ref:\t");
  const dead = makeHyperlink([makeRun("https://old.link")], "deadLink");
  const r1 = makeRun("\tRetrieved from ");
  const live = makeHyperlink([makeRun("https://acm.org")], "liveLink");
  const p = makeParagraph([r0, dead, r1, live]);

  tagParagraphTabular(p, [{ cellIndex: 0, tag: "s__reference" }]);

  assert.deepStrictEqual(shape(p), [
    { run: "Ref:\t", rebuilt: false },
    { sdt: "s__reference", token: "{{s__reference}}" },
    { run: "\tRetrieved from ", rebuilt: false },
    { verbatim: "liveLink" },
  ]);
});

test("bare value cell is replaced whole, the untouched label cell survives", () => {
  const r0 = makeRun("Course Code");
  const r1 = makeRun("\t");
  const r2 = makeRun("IT 316");
  const p = makeParagraph([r0, r1, r2]);
  tagParagraphTabular(p, [{ cellIndex: 1, tag: "s__course_code" }]);
  assert.deepStrictEqual(shape(p), [
    { run: "Course Code", rebuilt: false },
    { run: "\t", rebuilt: false },
    { sdt: "s__course_code", token: "{{s__course_code}}" },
  ]);
});

test("two slots in one paragraph each delegate to their own value cell", () => {
  // "Prepared by: \t names \t Checked by: \t names" - a label pair where each
  // label owns the value cell right after it.
  const r0 = makeRun("Prepared:");
  const r1 = makeRun("\tK. Albano\t");
  const r2 = makeRun("Checked:");
  const r3 = makeRun("\tI. Benitez");
  const p = makeParagraph([r0, r1, r2, r3]);
  tagParagraphTabular(p, [
    { cellIndex: 0, tag: "s__prepared" },
    { cellIndex: 2, tag: "s__checked" },
  ]);
  assert.deepStrictEqual(shape(p), [
    { run: "Prepared:", rebuilt: false },
    { run: "\t", rebuilt: true },
    { sdt: "s__prepared", token: "{{s__prepared}}" },
    { run: "\t", rebuilt: true },
    { run: "Checked:", rebuilt: false },
    { run: "\t", rebuilt: true },
    { sdt: "s__checked", token: "{{s__checked}}" },
  ]);
});

test("an opaque element carrying slot-overlapped text fails the compile loudly", () => {
  const r0 = makeRun("Note:\t");
  const control = makeOpaque("controlled value", "contentcontrol");
  const p = makeParagraph([r0, control]);
  assert.throws(
    () => tagParagraphTabular(p, [{ cellIndex: 0, tag: "s__note" }]),
    /contentcontrol element carrying text overlaps slot s__note/,
  );
});

test("an opaque element outside every cut survives verbatim", () => {
  const r0 = makeRun("Note:\tkept\tTail:");
  const drawing = makeOpaque("", "drawing");
  const p = makeParagraph([r0, drawing]);
  tagParagraphTabular(p, [{ cellIndex: 0, tag: "s__note" }]);
  assert.deepStrictEqual(shape(p).filter((s) => s.verbatim), [{ verbatim: "opaque(drawing)" }]);
});

test("cellValueOffset keeps a leading separator token as label", () => {
  assert.equal(cellValueOffsetOf(": value"), 2);
  assert.equal(cellValueOffsetOf("  \u2013  value"), 5);
  assert.equal(cellValueOffsetOf("value"), 0);
  assert.equal(cellValueOffsetOf("Label:"), 0);
});

function cellValueOffsetOf(text) {
  const script = buildCompilerScript("in.docx", "out.docx", {
    version: 1, slots: { scalars: [], loops: [] }, removeBlocks: [], removeBodyIndices: [],
  });
  const start = script.indexOf("function cellValueOffset");
  const end = script.indexOf("function tagParagraphTabular");
  // eslint-disable-next-line no-new-func -- same rationale as loadHelpers
  const { cellValueOffset } = new Function(`${script.slice(start, end)}\nreturn { cellValueOffset };`)();
  return cellValueOffset(text);
}
