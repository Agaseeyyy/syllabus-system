"use strict";

// §143 — section-generation invalid-JSON retry waste. The owner run failed
// attempt 0 with finishReason=stop, outputTokens=5727/16000 and a JSON.parse
// error at character 21544: a malformed envelope, NOT truncation. These tests
// pin the scoped envelope repair (default ON) without weakening zod validation.

const test = require("node:test");
const assert = require("node:assert/strict");
const { z } = require("zod");
const { parseAndValidate, sectionJsonRepairEnabled } = require("../src/modules/ai/llm/parse-validate");

const SECTION_SCHEMA = z.object({ course_assessment_measures: z.string() });
const STRICT_SCHEMA = z.object({ course_assessment_measures: z.string(), other: z.string() });

function parse(raw, schema = SECTION_SCHEMA) {
  return parseAndValidate(raw, schema, undefined, { noCoercion: true });
}

test("§143: the repair kill switch defaults ON and only 'false' disables it", () => {
  assert.equal(sectionJsonRepairEnabled(undefined), true);
  assert.equal(sectionJsonRepairEnabled(""), true);
  assert.equal(sectionJsonRepairEnabled("false"), false);
  assert.equal(sectionJsonRepairEnabled("FALSE"), false);
});

test("§143: valid section JSON is untouched and never logs a repair", () => {
  const raw = JSON.stringify({ course_assessment_measures: "<p><strong>Rubric</strong></p>" });
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    assert.deepEqual(parse(raw), { course_assessment_measures: "<p><strong>Rubric</strong></p>" });
  } finally {
    console.warn = original;
  }
  assert.equal(warnings.some(line => line.includes("repaired JSON envelope")), false);
});

test("§143: an unescaped quote in an HTML attribute is repaired in place, content preserved", () => {
  const raw = '{"course_assessment_measures":"<p><strong>WEB RUBRIC</strong></p><table><tr><th class="wide">Midterm</th></tr></table>"}';
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  let value;
  try {
    value = parse(raw);
  } finally {
    console.warn = original;
  }
  assert.equal(value.course_assessment_measures, '<p><strong>WEB RUBRIC</strong></p><table><tr><th class="wide">Midterm</th></tr></table>');
  const repairLine = warnings.find(line => line.includes("repaired JSON envelope"));
  assert.ok(repairLine, "the repair is logged transparently");
  assert.match(repairLine, /2 unescaped quote\(s\)/);
  assert.equal(repairLine.includes("WEB RUBRIC"), false, "no payload content is logged");
});

test("§143: quoted prose inside a string survives the same repair", () => {
  const raw = '{"course_assessment_measures":"He said "hello" during the oral report."}';
  assert.equal(parse(raw).course_assessment_measures, 'He said "hello" during the oral report.');
});

test("§143: repair happens after control-character sanitization, never instead of it", () => {
  const raw = '{"course_assessment_measures":"line one\nline two with a "quote" inside"}';
  const value = parse(raw);
  assert.equal(value.course_assessment_measures, 'line one\nline two with a "quote" inside');
});

test("§143: a repaired envelope still has to pass the same zod schema", () => {
  const raw = '{"course_assessment_measures":"a "quoted" value"}';
  let failure = null;
  try { parse(raw, STRICT_SCHEMA); } catch (error) { failure = error; }
  assert.ok(failure, "schema rejection is not repaired away");
  assert.equal(failure.status, "AI_INVALID_OUTPUT");
});

test("§143: AI_SECTION_JSON_REPAIR=false restores the strict invalid-JSON path", () => {
  const saved = process.env.AI_SECTION_JSON_REPAIR;
  process.env.AI_SECTION_JSON_REPAIR = "false";
  const raw = '{"course_assessment_measures":"a "quoted" value"}';
  let failure = null;
  try { parse(raw); } catch (error) { failure = error; }
  process.env.AI_SECTION_JSON_REPAIR = saved;
  assert.ok(failure, "the kill switch fails the malformed payload");
  assert.equal(failure.status, "AI_INVALID_JSON");
  assert.match(failure.parseError, /Expected ',' or '}' after property value/);
});

test("§143: a payload that is not a JSON document is still rejected", () => {
  let failure = null;
  try { parse("I could not complete that."); } catch (error) { failure = error; }
  assert.ok(failure);
  assert.equal(failure.status, "AI_INVALID_JSON");
});
