import { describe, expect, it } from "vitest";

import { computeScheduleCoverage } from "@/modules/syllabus/utils/schedule-coverage";
import type { SyllabusContents, TemplateStructure } from "@/shared/types/syllabus";

const structure = {
  loops: [
    {
      name: "learning_plan",
      semantic: { id: "plan", role: "learning_plan", confirmed: true },
      fields: [{ name: "time_frame_contact_hours" }],
    },
  ],
} as TemplateStructure;

const rows = (weeks: string[]): SyllabusContents => ({
  learning_plan: weeks.map((week) => ({ time_frame_contact_hours: week, content_area: "Topic" })),
});

describe("computeScheduleCoverage", () => {
  it("reports the missing final week for an imported 18-week plan in a 19-week term", () => {
    const contents = rows([
      "Week 1", "Week 2 – 3", "Week 4", "Week 5 – 6", "Week 7 – 8", "CARE WEEK",
      "Week 10 - 11", "Week 12", "Week 13 – 14", "Week 15 – 16", "Week 17", "CARE WEEK",
    ]);
    expect(computeScheduleCoverage({ contents, structure, termWeeks: 19 })).toEqual({
      coveredThrough: 18,
      termWeeks: 19,
      coveredWeeks: 18,
      missingWeeks: [19],
      gaps: [],
      overTerm: false,
    });
  });

  it("counts a trailing CARE row as the week it occupies", () => {
    const contents = rows([
      "Week 1", "Weeks 2-3", "Weeks 4-5", "Weeks 6-7", "Weeks 8-9", "CARE WEEK",
      "Weeks 11-12", "Weeks 13-14", "Weeks 15-16", "Weeks 17-18", "CARE WEEK",
    ]);
    expect(computeScheduleCoverage({ contents, structure, termWeeks: 19 })).toEqual({
      coveredThrough: 19,
      termWeeks: 19,
      coveredWeeks: 19,
      missingWeeks: [],
      gaps: [],
      overTerm: false,
    });
  });

  it("reports a gap inside the numbered weeks", () => {
    const coverage = computeScheduleCoverage({
      contents: rows(["Week 1", "Week 3"]),
      structure,
      termWeeks: 3,
    });
    expect(coverage).toEqual({
      coveredThrough: 3,
      termWeeks: 3,
      coveredWeeks: 2,
      missingWeeks: [],
      gaps: [2],
      overTerm: false,
    });
  });

  it("flags a plan that runs past the term and reads styled cells", () => {
    const contents = rows([
      '<p style="margin-top:0pt">Week 18</p>',
      '<p style="margin-top:0pt"><span>Week&nbsp;20</span></p>',
    ]);
    const coverage = computeScheduleCoverage({ contents, structure, termWeeks: 19 });
    expect(coverage?.overTerm).toBe(true);
    expect(coverage?.missingWeeks).toEqual([]);
    expect(coverage?.coveredThrough).toBe(20);
  });

  it("returns null without a declared learning plan, term, or week cells", () => {
    expect(computeScheduleCoverage({ contents: rows(["Week 1"]), structure: { loops: [] }, termWeeks: 19 })).toBeNull();
    expect(computeScheduleCoverage({ contents: rows(["Week 1"]), structure, termWeeks: undefined })).toBeNull();
    expect(computeScheduleCoverage({ contents: { learning_plan: [] }, structure, termWeeks: 19 })).toBeNull();
    expect(computeScheduleCoverage({
      contents: { learning_plan: [{ content_area: "No week here" }] },
      structure,
      termWeeks: 19,
    })).toBeNull();
  });
});
