import { describe, expect, it } from "vitest";

import { normalizeDraftContents } from "@/modules/syllabus/utils/syllabus-contents";

/**
 * Integration guard for the annotation merge: the AI action returns contents
 * carrying <span data-annotation>, and the draft form runs every value through
 * normalizeDraftContents before it is rendered or saved. If this normalization
 * drops the attribute, the mark exists in the action response and nowhere else.
 */
const structure = {
  variables: [
    { name: "course_description" },
    { name: "continuous_quality_improvement_measures" },
    { name: "prepared_by" },
  ],
  loops: [{
    name: "learning_plan",
    semantic: { role: "learning_plan", confirmed: true },
    fields: [
      { name: "week" },
      { name: "content", semantic: { confirmed: true, role: "learning_content", id: "c" } },
    ],
  }],
} as never;

const annotatedContents = {
  course_description: '<p>Students examine <span data-annotation="gad">gender-responsive design</span>.</p>',
  continuous_quality_improvement_measures:
    '<p>Manuscripts are returned when <span data-annotation="ai">similarity and AI-generated content exceed the threshold</span>.</p>',
  learning_plan: [{ week: "1", content: '<p>(4) <span data-annotation="sdg">Quality Education</span> projects</p>' }],
  _revisionMeta: { instruction: "keep" },
};

describe("annotation merge through the draft form normalizer", () => {
  it("keeps every data-annotation span the AI action returned", () => {
    const normalized = normalizeDraftContents({ contents: annotatedContents, structure });
    const spans = (JSON.stringify(normalized).match(/data-annotation/g) ?? []).length;
    expect(spans).toBe(3);
    expect(normalized.course_description).toContain('data-annotation="gad"');
    expect(normalized.continuous_quality_improvement_measures).toContain('data-annotation="ai"');
    expect((normalized.learning_plan as { content: string }[])[0].content).toContain('data-annotation="sdg"');
  });
});

describe("locked cells keep their marks", () => {
  it("a locked program_indicator survives normalize and the JSON row", () => {
    const lockedStructure = {
      variables: [],
      loops: [{
        name: "program_outcomes",
        valueSource: "program",
        semantic: { role: "program_outcomes", confirmed: true },
        fields: [
          { name: "program_indicator", locked: true, valueSource: "program" },
          { name: "outcome", locked: true, valueSource: "program" },
        ],
      }],
    } as never;
    const annotated = {
      program_outcomes: [{
        program_indicator: '<p>Demonstrate <span data-annotation="gad">inclusive design</span> practices.</p>',
        outcome: '<p>(4) <span data-annotation="sdg">Quality Education</span></p>',
      }],
    };
    const normalized = normalizeDraftContents({ contents: annotated, structure: lockedStructure });
    const row = (normalized.program_outcomes as Record<string, string>[])[0];
    expect(row.program_indicator).toContain('data-annotation="gad"');
    expect(row.outcome).toContain('data-annotation="sdg"');
    const stored = JSON.parse(JSON.stringify(normalized));
    expect((JSON.stringify(stored).match(/data-annotation/g) ?? []).length).toBe(2);
  });
});
