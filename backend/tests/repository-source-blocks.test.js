const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildRepositoryImportSource,
  splitCellHtml,
} = require("../src/modules/syllabus/utils/repository-standards");

function sourceFixture() {
  const courseOutcomes = Array.from({ length: 8 }, (_, index) =>
    `<p><strong>CO${index + 1}:</strong> Outcome ${index + 1}.</p>`,
  ).join("");
  return {
    id: "source_1",
    template: {
      structure: {
        variables: [],
        loops: [{
          name: "outcome_framework",
          label: "Outcome-Based Curriculum Framework",
          fields: [
            { name: "core_values", label: "Core Values" },
            { name: "course_outcomes", label: "Course Outcomes" },
          ],
        }],
      },
    },
    contents: {
      outcome_framework: [{ core_values: "<p>Core value</p>", course_outcomes: courseOutcomes }],
    },
  };
}

test("repository loop cells expose one paragraph block per CO", () => {
  const source = sourceFixture();
  const { sourceBlocks, sections } = buildRepositoryImportSource(source, source.template.structure);
  const cell = sourceBlocks.find(block =>
    block.kind === "cell" && block.html.includes("CO1:") && block.html.includes("CO8:"));
  assert.ok(cell, "the CO source cell block should exist");

  const paragraphs = sourceBlocks.filter(block => block.id.startsWith(`${cell.id}:p`));
  assert.equal(paragraphs.length, 8);
  assert.deepEqual(paragraphs.map(block => block.id), Array.from({ length: 8 }, (_, index) => `${cell.id}:p${index}`));
  assert.ok(paragraphs.every(block => block.containerId === cell.id));
  paragraphs.forEach((block, index) => {
    assert.match(block.html, new RegExp(`CO${index + 1}:`));
    assert.equal((block.html.match(/CO\d+:/g) ?? []).length, 1);
  });

  const html = sections.join("\n");
  assert.match(html, new RegExp(`data-import-cell-id="${cell.id}"`));
  for (let index = 0; index < 8; index += 1) {
    assert.ok(html.includes(`data-import-block-id="${cell.id}:p${index}"`));
  }
});

test("single-record and plain-text cells stay single blocks", () => {
  const single = splitCellHtml("<p>Only one outcome.</p>", "cell");
  assert.equal(single.blocks.length, 1);
  assert.equal(single.blocks[0].id, "cell:p0");
  assert.ok(single.cellHtml.includes('data-import-block-id="cell:p0"'));

  const plain = splitCellHtml("Plain narrative text", "cell");
  assert.equal(plain.blocks.length, 1);
  assert.equal(plain.blocks[0].html, "Plain narrative text");

  const empty = splitCellHtml("   ", "cell");
  assert.deepEqual(empty, { cellHtml: "", blocks: [] });
});
