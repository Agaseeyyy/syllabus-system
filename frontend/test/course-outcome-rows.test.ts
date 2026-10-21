import { describe, expect, test } from "vitest";
import type { TemplateLoop } from "@/shared/types/syllabus";
import {
  buildCourseOutcomeRows,
  countUnlistedCourseOutcomeRows,
  findCourseOutcomeLoop,
  findSelectedCourseOutcomeIds,
} from "@/modules/syllabus/utils/course-outcome-rows";

const items = [
  { id: "second", code: "CAT-2", text: "Evaluate system tradeoffs." },
  { id: "first", code: "CAT-1", text: "Design a normalized schema." },
];

describe("course outcome rows", () => {
  test("finds a semantic course outcome loop", () => {
    const loop = { name: "outcomes", semantic: { role: "course_outcomes" } } as TemplateLoop;
    expect(findCourseOutcomeLoop({ loops: [loop] })).toBe(loop);
  });

  test("uses selection order and generates contiguous codes in separate columns", () => {
    const loop = {
      name: "outcomes",
      fields: [
        { name: "code" },
        { name: "statement", binding: "course_outcomes" },
        { name: "indicator" },
      ],
    } satisfies TemplateLoop;
    expect(buildCourseOutcomeRows({ loop, items })).toEqual([
      { code: "CO1", statement: items[0].text, indicator: "" },
      { code: "CO2", statement: items[1].text, indicator: "" },
    ]);
  });

  test("writes combined rich-text cells with escaped catalog text", () => {
    const loop = {
      name: "outcomes",
      fields: [{ name: "outcome", binding: "course_outcomes", richText: true }],
    } satisfies TemplateLoop;
    expect(
      buildCourseOutcomeRows({
        loop,
        items: [{ id: "x", code: "X", text: 'Compare A & B < "C".' }],
      }),
    ).toEqual([
      { outcome: "<p><strong>CO1:</strong> Compare A &amp; B &lt; &quot;C&quot;.</p>" },
    ]);
  });

  test("formats a combined outcome like managed PO values when richText is omitted", () => {
    const loop = {
      name: "outcomes",
      fields: [{ name: "outcome", binding: "course_outcomes" }],
    } satisfies TemplateLoop;

    expect(buildCourseOutcomeRows({ loop, items: [items[0]] })).toEqual([
      { outcome: "<p><strong>CO1:</strong> Evaluate system tradeoffs.</p>" },
    ]);
  });

  test("matches existing rows and counts authored outcomes outside the catalog", () => {
    const loop = {
      name: "outcomes",
      fields: [{ name: "outcome", binding: "course_outcomes", richText: true }],
    } satisfies TemplateLoop;
    const rows = [
      { outcome: "<p>CO8: Evaluate system tradeoffs.</p>" },
      { outcome: "<p>CO9: An instructor-authored outcome.</p>" },
      { outcome: "" },
    ];
    expect(findSelectedCourseOutcomeIds({ loop, rows, items })).toEqual(["second"]);
    expect(countUnlistedCourseOutcomeRows({ loop, rows, items })).toBe(1);
  });
});
