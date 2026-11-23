"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  toOrderedOutcomeList,
  normalizeGeneratedValue,
  isLearningOutcomeField,
} = require("../src/modules/ai/generation/learning-outcome-list");

const listItems = (html) => [...html.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) => match[1]);

test("three newline-separated outcomes become one <ol> with three <li>", () => {
  const out = toOrderedOutcomeList("Recognize the institutional VMG.\nDescribe the computing industry.\nIdentify baseline skills.");
  assert.match(out, /^<ol>/);
  assert.match(out, /<\/ol>$/);
  assert.equal(listItems(out).length, 3);
  assert.equal(out, "<ol><li>Recognize the institutional VMG.</li><li>Describe the computing industry.</li><li>Identify baseline skills.</li></ol>");
});

test("manual 1. / 1) / (1) / 1 - prefixes are stripped so the <ol> is not double-numbered", () => {
  const out = toOrderedOutcomeList("1. Recognize the VMG.\n2) Describe the industry.\n(3) Identify baseline skills.\n4 - Apply concepts.");
  assert.equal(out, "<ol><li>Recognize the VMG.</li><li>Describe the industry.</li><li>Identify baseline skills.</li><li>Apply concepts.</li></ol>");
  assert.doesNotMatch(out, /\b[1-4][.)]/);
});

test("an already single <ol> is left unchanged and no list is nested", () => {
  const input = "<ol><li>Recognize.</li><li>Describe.</li></ol>";
  assert.equal(toOrderedOutcomeList(input), input);
  const twoLists = "<ol><li>Recognize.</li><li>Describe.</li></ol><ol><li>Identify.</li></ol>";
  const out = toOrderedOutcomeList(twoLists);
  assert.equal((out.match(/<ol>/g) ?? []).length, 1); // flattened into one list
  assert.equal(listItems(out).length, 3);
  assert.doesNotMatch(out, /<ol>[\s\S]*<ol>/); // no nesting
});

test("a <ul> of outcomes is converted to a numbered <ol>", () => {
  const out = toOrderedOutcomeList("<ul><li>Recognize.</li><li>Describe.</li><li>Identify.</li></ul>");
  assert.equal(out, "<ol><li>Recognize.</li><li>Describe.</li><li>Identify.</li></ol>");
  assert.doesNotMatch(out, /<ul>/);
});

test("a single outcome stays a paragraph, not a one-item list", () => {
  assert.equal(toOrderedOutcomeList("Recognize the VMG."), "<p>Recognize the VMG.</p>");
  assert.equal(toOrderedOutcomeList("<p>N/A</p>"), "<p>N/A</p>");
});

test("inline <strong>/<em>/link formatting is preserved inside each item", () => {
  const out = toOrderedOutcomeList('1. <strong>Recognize</strong> the VMG.\n2. Describe <em>scope</em> and <a href="http://x">the link</a>.');
  assert.equal(out, '<ol><li><strong>Recognize</strong> the VMG.</li><li>Describe <em>scope</em> and <a href="http://x">the link</a>.</li></ol>');
});

test("<p>-separated and <br>-separated inputs are handled", () => {
  assert.equal(
    toOrderedOutcomeList("<p>Recognize.</p><p>Describe.</p>"),
    "<ol><li>Recognize.</li><li>Describe.</li></ol>",
  );
  assert.equal(
    toOrderedOutcomeList("Recognize.<br>Describe.<br>Identify."),
    "<ol><li>Recognize.</li><li>Describe.</li><li>Identify.</li></ol>",
  );
});

test("a topic heading outside the list is preserved, not numbered as an outcome", () => {
  const out = toOrderedOutcomeList("<p><strong>Week 1 objectives:</strong></p><ul><li>Recognize.</li><li>Describe.</li></ul>");
  assert.equal(out, "<p><strong>Week 1 objectives:</strong></p><ol><li>Recognize.</li><li>Describe.</li></ol>");
});

test("empty/whitespace and non-string values are unchanged", () => {
  assert.equal(toOrderedOutcomeList("   \n  "), "   \n  ");
  assert.equal(toOrderedOutcomeList(""), "");
  assert.equal(toOrderedOutcomeList(null), null);
  assert.equal(toOrderedOutcomeList(undefined), undefined);
});

test("only learning_outcome role fields are converted; course_outcome/alignment are untouched", () => {
  const entry = {
    name: "learning_plan",
    fields: [
      { name: "desired_learning_outcomes", semantic: { confirmed: true, role: "learning_outcome" } },
      { name: "course_outcome", semantic: { confirmed: true, role: "course_outcome" } },
      { name: "course_objective", semantic: { confirmed: true, role: "course_outcome" } },
      { name: "content_area", semantic: { confirmed: true, role: "learning_content" } },
    ],
  };
  const rows = [{
    desired_learning_outcomes: "Recognize.\nDescribe.",
    course_outcome: "1. CO1 statement.\n2. CO2 statement.",
    course_objective: "CO1, CO2",
    content_area: "Line one.\nLine two.",
  }];
  const out = normalizeGeneratedValue({ value: rows, entry });
  assert.equal(out[0].desired_learning_outcomes, "<ol><li>Recognize.</li><li>Describe.</li></ol>");
  assert.equal(out[0].course_outcome, "1. CO1 statement.\n2. CO2 statement.");
  assert.equal(out[0].course_objective, "CO1, CO2");
  assert.equal(out[0].content_area, "Line one.\nLine two.");
});

test("role detection is driven by semantic role, not by the column label", () => {
  assert.equal(isLearningOutcomeField({ name: "weekly_goal", semantic: { role: "learning_outcome" } }), true);
  assert.equal(isLearningOutcomeField({ name: "desired_learning_outcomes", semantic: { role: "course_outcome" } }), false);
  assert.equal(isLearningOutcomeField({ name: "desired_learning_outcomes" }), false);
});

test("fresh-generation proposal construction wires the converter in", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "modules", "ai", "generation", "fresh-generation-proposal.js"), "utf8");
  assert.match(source, /normalizeGeneratedValue\(\{ value: suggestion\[entry\.name\], entry \}\)/);
});
