"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { analyzeTemplateStructure } = require("../src/modules/templates/analysis/structure-classifier");
const { applyReAskFixes } = require("../src/modules/templates/analysis/re-ask");
const { SYSTEM_PROMPT } = require("../src/modules/templates/analysis/prompt");
const { REASK_SYSTEM_PROMPT } = require("../src/modules/templates/analysis/re-ask");

const STRUCTURE = {
  sections: [
    { blockId: "p_1", type: "paragraph", text: "I. COURSE TITLE", fullText: "I. COURSE TITLE", bodyIndex: 0 },
    { blockId: "p_2", type: "paragraph", text: "Capstone 1", fullText: "Capstone 1", bodyIndex: 1 },
  ],
};

function macroAnswer(variables) {
  return JSON.stringify({ variables, loops: [], lockedFields: [], replaceableRegions: [] });
}

test("repeated semantic values get unique slot IDs while retaining their document anchors", async () => {
  let calls = 0;
  const result = await analyzeTemplateStructure({ sections: STRUCTURE.sections.map((section, index) => ({
    ...section, text: `Display value ${index}`, fullText: `Display value ${index}`,
  })) }, {
    generateText: async () => {
      calls += 1;
      return { text: macroAnswer([
        { name: "course_title", label: "Cover title", binding: "course_title", source: { blockId: "p_1" } },
        { name: "course_title", label: "Course title", binding: "course_title", source: { blockId: "p_2" } },
      ]) };
    },
  });
  assert.equal(calls, 1);
  const titles = result.variables.filter(variable => variable.binding === "course_title");
  assert.equal(titles.length, 2);
  assert.equal(new Set(titles.map(variable => variable.name)).size, 2);
  assert.deepEqual(titles.map(variable => variable.source.blockId), ["p_1", "p_2"]);
});

test("clean classification skips the re-ask round entirely", async () => {
  const calls = [];
  const result = await analyzeTemplateStructure(STRUCTURE, {
    generateText: async (opts) => {
      calls.push(opts.system);
      return {
        text: macroAnswer([
          { name: "title_line", label: "Title", binding: "user_input", source: { blockId: "p_2" } },
        ]),
      };
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0], SYSTEM_PROMPT);
  assert.equal(result.variables[0].binding, "user_input");
});

test("issues trigger exactly one re-ask; a good fix passes", async () => {
  const systems = [];
  const prompts = [];
  const result = await analyzeTemplateStructure(STRUCTURE, {
    generateText: async (opts) => {
      systems.push(opts.system);
      prompts.push(opts.prompt);
      if (opts.system === SYSTEM_PROMPT) {
        // missing binding → missing_binding issue
        return { text: macroAnswer([{ name: "title_line", label: "Title", source: { blockId: "p_2" } }]) };
      }
      assert.equal(opts.system, REASK_SYSTEM_PROMPT);
      return { text: JSON.stringify({ fixes: [{ slot: "variable:title_line", binding: "user_input" }] }) };
    },
  });
  assert.equal(systems.length, 2);
  assert.match(prompts[1], /missing_binding/);
  assert.equal(result.variables[0].binding, "user_input");
});

test("a still-invalid classification after the re-ask rejects loudly", async () => {
  await assert.rejects(
    analyzeTemplateStructure(STRUCTURE, {
      generateText: async (opts) => {
        if (opts.system === SYSTEM_PROMPT) {
          return { text: macroAnswer([{ name: "ghost", label: "G", binding: "user_input", source: { blockId: "tbl_404" } }]) };
        }
        return { text: JSON.stringify({ fixes: [] }) };
      },
    }),
    (err) => {
      assert.equal(err.status, 502);
      assert.match(err.message, /variable:ghost/);
      return true;
    },
  );
});

test("applyReAskFixes renames, patches fields, and drops slots", () => {
  const combined = {
    variables: [{ name: "dup_one", binding: "user_input" }],
    loops: [
      {
        name: "outline",
        source: { tableBlockId: "tbl_9", templateRowIndex: 99 },
        fields: [{ name: "week", cellIndex: 7 }, { name: "ghost_col", cellIndex: 0 }],
      },
    ],
    lockedFields: [],
    replaceableRegions: [],
  };
  const fixed = applyReAskFixes(combined, [
    { slot: "variable:dup_one", name: "title", binding: "course_title" },
    { slot: "loop:outline", source: { tableBlockId: "tbl_2", templateRowIndex: 1 } },
    { slot: "field:outline.week", cellIndex: 0 },
    { slot: "field:outline.ghost_col", drop: true },
    { slot: "variable:not_a_slot", binding: "course_code" },
  ]);
  assert.equal(fixed.variables[0].name, "title");
  assert.equal(fixed.variables[0].binding, "course_title");
  assert.deepEqual(fixed.loops[0].source, { tableBlockId: "tbl_2", templateRowIndex: 1 });
  assert.deepEqual(fixed.loops[0].fields, [{ name: "week", cellIndex: 0 }]);
  // original untouched (pure patch on a copy)
  assert.equal(combined.variables[0].name, "dup_one");
});
