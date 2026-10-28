import { describe, expect, it } from "vitest";

import { computeCopilotWarnings } from "@/modules/syllabus/utils/copilot-warnings";
import type { SyllabusContents, TemplateStructure } from "@/shared/types/syllabus";

const structure = {
  loops: [
    {
      name: "learning_plan",
      semantic: { id: "plan", role: "learning_plan", confirmed: true },
      fields: [
        { name: "time_frame_contact_hours", semantic: { id: "week", role: "week_range", confirmed: true } },
        { name: "content_area", semantic: { id: "content", role: "learning_content", confirmed: true } },
      ],
    },
    {
      name: "assessment",
      semantic: { id: "assessment", role: "rubric", confirmed: true },
      fields: [{ name: "task", semantic: { id: "task", role: "assessment", confirmed: true } }],
    },
  ],
  variables: [
    { name: "suggested_additional_references", semantic: { id: "refs", role: "references", confirmed: true } },
  ],
} as unknown as TemplateStructure;

const contents = (weeks: string[], options: { content?: string[]; references?: string } = {}): SyllabusContents => ({
  learning_plan: weeks.map((week, index) => ({
    time_frame_contact_hours: week,
    content_area: options.content?.[index] ?? `Topic ${index + 1}`,
  })),
  assessment: [{ task: "Quiz" }],
  suggested_additional_references: options.references ?? "Kurose, J. (2021). Computer Networking.",
});

describe("computeCopilotWarnings", () => {
  it("sends a specific week-add instruction for a short schedule", () => {
    const warnings = computeCopilotWarnings({ contents: contents(["Week 1", "Weeks 2-18"]), structure, termWeeks: 19 });
    expect(warnings).toHaveLength(1);
    expect(warnings[0].title).toBe("Schedule is short of the term");
    expect(warnings[0].detail).toContain("Week 19");
    expect(warnings[0].action).toEqual({
      label: "Adjust schedule",
      instruction: "Adjust only the existing topics in the learning plan so the schedule covers Weeks 1 to 19. Do not add new topics; divide, combine, or shift the existing topics as needed.",
    });
  });

  it("names a gap inside the schedule", () => {
    const warnings = computeCopilotWarnings({ contents: contents(["Week 1", "Week 3"]), structure, termWeeks: 3 });
    expect(warnings).toHaveLength(1);
    expect(warnings[0].title).toBe("Schedule has a gap");
    expect(warnings[0].detail).toContain("Week 2");
    expect(warnings[0].action?.label).toBe("Adjust schedule");
    expect(warnings[0].action?.instruction).toContain("Weeks 1 to 3");
  });

  it("warns when the schedule exceeds the term without offering an edit", () => {
    const warnings = computeCopilotWarnings({ contents: contents(["Week 1", "Week 20"]), structure, termWeeks: 19 });
    expect(warnings[0].title).toBe("Schedule exceeds the term");
    expect(warnings[0].action).toBeUndefined();
  });

  it("counts empty editable cells but not the reference collection", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1"], { content: [""], references: "" }),
      structure,
      termWeeks: 1,
    });
    expect(warnings.map((warning) => warning.id)).toEqual(["empty_fields", "references"]);
    expect(warnings[0].detail).toBe("1 empty cell across 1 section.");
    expect(warnings[0].action?.label).toBe("Fill empty cells");
    expect(warnings[0].action?.instruction).toBe("Fill every empty cell in learning_plan without changing existing content.");
    expect(warnings[1].action?.label).toBe("Add references");
    expect(warnings[1].action?.instruction).toBe("Generate a complete reference list for this course from the library catalog.");
  });

  it("keeps all three categories in schedule, empty, reference order", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-18"], { content: ["", ""], references: "" }),
      structure,
      termWeeks: 19,
    });
    expect(warnings.map((warning) => warning.id)).toEqual(["schedule", "empty_fields", "references"]);
  });

  it("returns nothing when the draft is complete and on term", () => {
    const warnings = computeCopilotWarnings({ contents: contents(["Week 1", "Weeks 2-19"]), structure, termWeeks: 19 });
    expect(warnings).toEqual([]);
  });
});
