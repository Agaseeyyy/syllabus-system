import { describe, expect, it } from "vitest";

import { computeCopilotWarnings } from "@/modules/syllabus/utils/copilot-warnings";
import type { SyllabusContents, SyllabusLoopRow, TemplateStructure } from "@/shared/types/syllabus";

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

/** Default rows carry an SDG so the pre-existing cases stay about their own category. */
const topicRow = (week: string, topic: string, sdgIds: string | null = '["SDG4"]'): SyllabusLoopRow => ({
  time_frame_contact_hours: week,
  content_area: topic,
  ...(sdgIds === null ? {} : { _sdgIds: sdgIds }),
});

const contents = (
  weeks: string[],
  options: { content?: string[]; references?: string; plan?: SyllabusLoopRow[] } = {},
): SyllabusContents => ({
  learning_plan: options.plan ?? weeks.map((week, index) =>
    topicRow(week, options.content?.[index] ?? `Topic ${index + 1}`)),
  assessment: [{ task: "Quiz" }],
  suggested_additional_references: options.references ?? "Kurose, J. (2021). Computer Networking.",
});

const mapAction = {
  label: "Map SDGs",
  instruction: "Add applicable SDGs to every topic in the learning_plan without changing the topic text.",
};

describe("computeCopilotWarnings", () => {
  it("sends a specific week-add instruction for a short schedule", () => {
    const warnings = computeCopilotWarnings({ contents: contents(["Week 1", "Weeks 2-18"]), structure, termWeeks: 19 });
    expect(warnings).toHaveLength(1);
    expect(warnings[0].title).toBe("Schedule is short of the term");
    expect(warnings[0].detail).toContain("Week 19");
    expect(warnings[0].action).toEqual({
      label: "Adjust schedule",
      instruction: "Adjust only the existing topics in the learning plan so the schedule covers Weeks 1 to 19. Do not add new topics; divide, combine, or shift the existing topics as needed.",
      request: { kind: "schedule_fit", termWeeks: 19 },
    });
  });

  it("names a gap inside the schedule", () => {
    const warnings = computeCopilotWarnings({ contents: contents(["Week 1", "Week 3"]), structure, termWeeks: 3 });
    expect(warnings).toHaveLength(1);
    expect(warnings[0].title).toBe("Schedule has a gap");
    expect(warnings[0].detail).toContain("Week 2");
    expect(warnings[0].action).toBeUndefined();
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

  it("keeps all four categories in schedule, empty, SDG, reference order", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-18"], {
        plan: [topicRow("Week 1", "", null), topicRow("Weeks 2-18", "Topic 2", null)],
        references: "",
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings.map((warning) => warning.id)).toEqual(["schedule", "empty_fields", "topic_sdgs", "references"]);
  });

  it("returns nothing when the draft is complete, mapped and on term", () => {
    const warnings = computeCopilotWarnings({ contents: contents(["Week 1", "Weeks 2-19"]), structure, termWeeks: 19 });
    expect(warnings).toEqual([]);
  });
});

describe("topic SDG warning", () => {
  it("stays quiet when every topic already has an SDG", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"]),
      structure,
      termWeeks: 19,
    });
    expect(warnings.some((warning) => warning.id === "topic_sdgs")).toBe(false);
  });

  it("reports exact copy when no topic has an SDG", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"], {
        plan: [topicRow("Week 1", "Topic 1", null), topicRow("Weeks 2-19", "Topic 2", null)],
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings).toEqual([{
      id: "topic_sdgs",
      title: "No topic SDGs mapped",
      detail: "2 topics across 1 section have no SDG mapped.",
      action: mapAction,
    }]);
  });

  it("reports partial coverage as incomplete", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"], {
        plan: [topicRow("Week 1", "Topic 1"), topicRow("Weeks 2-19", "Topic 2", null)],
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings).toEqual([{
      id: "topic_sdgs",
      title: "Topic SDGs are incomplete",
      detail: "1 of 2 topics has no SDG mapped.",
      action: mapAction,
    }]);
  });

  it("does not count blank topic rows or CARE rows", () => {
    const blank = topicRow("Week 1", "", null);
    const care: SyllabusLoopRow = {
      time_frame_contact_hours: "CARE Week",
      content_area: "Well-being check-in",
      row_type: "care_week",
    };
    const mapped = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"], { plan: [blank, care, topicRow("Weeks 2-19", "Topic 2")] }),
      structure,
      termWeeks: 19,
    });
    expect(mapped.some((warning) => warning.id === "topic_sdgs")).toBe(false);

    const unmapped = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"], {
        plan: [blank, care, topicRow("Weeks 2-19", "Topic 2", null)],
      }),
      structure,
      termWeeks: 19,
    });
    expect(unmapped.find((warning) => warning.id === "topic_sdgs")?.detail)
      .toBe("1 topic across 1 section has no SDG mapped.");
  });

  it("excludes a CARE-marked content row from the unmapped topic count", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-9", "Week 10"], {
        plan: [
          topicRow("Week 1", "Topic 1", null),
          { time_frame_contact_hours: "Week 10", content_area: "<p><strong>CARE WEEK</strong></p>" },
          topicRow("Weeks 2-9", "Topic 2", null),
        ],
      }),
      structure,
      termWeeks: 10,
    });
    expect(warnings.find((warning) => warning.id === "topic_sdgs")).toEqual({
      id: "topic_sdgs",
      title: "No topic SDGs mapped",
      detail: "2 topics across 1 section have no SDG mapped.",
      action: mapAction,
    });
  });

  it("still skips a row identified only by row_type care_week", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"], {
        plan: [
          topicRow("Week 1", "Topic 1", null),
          { time_frame_contact_hours: "CARE Week", content_area: "Well-being check-in", row_type: "care_week" },
          topicRow("Weeks 2-19", "Topic 2", null),
        ],
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings.find((warning) => warning.id === "topic_sdgs")?.detail)
      .toBe("2 topics across 1 section have no SDG mapped.");
  });

  it("skips a normal topic row that contains the CARE WEEK marker", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Week 10"], {
        plan: [
          topicRow("Week 1", "Topic 1"),
          { time_frame_contact_hours: "Week 10", content_area: "<p>CARE WEEK Academic consultation</p>" },
        ],
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings.some((warning) => warning.id === "topic_sdgs")).toBe(false);
  });

  it("shows no SDG warning when only CARE rows remain unmapped", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-9", "Week 19"], {
        plan: [
          topicRow("Week 1", "Topic 1"),
          { time_frame_contact_hours: "Week 10", content_area: "<p><strong>CARE WEEK</strong></p>" },
          topicRow("Weeks 11-18", "Topic 2"),
          { time_frame_contact_hours: "Week 19", content_area: "CARE WEEK" },
        ],
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings.some((warning) => warning.id === "topic_sdgs")).toBe(false);
  });

  it("does not skip topics that merely mention care or week separately", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"], {
        plan: [
          topicRow("Week 1", "<p>Continuity of care planning</p>", null),
          topicRow("Weeks 2-19", "<p>Weekly seminar schedule</p>", null),
        ],
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings.find((warning) => warning.id === "topic_sdgs")?.detail)
      .toBe("2 topics across 1 section have no SDG mapped.");
  });

  it("does not warn when the plan has no topic SDG field", () => {
    const disabled = {
      ...structure,
      loops: structure.loops?.map((loop) =>
        loop.name === "learning_plan" ? { ...loop, topicSdgFieldId: null } : loop),
    } as unknown as TemplateStructure;
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"], {
        plan: [topicRow("Week 1", "Topic 1", null), topicRow("Weeks 2-19", "Topic 2", null)],
      }),
      structure: disabled,
      termWeeks: 19,
    });
    expect(warnings.some((warning) => warning.id === "topic_sdgs")).toBe(false);
  });

  it("counts a rendered SDG Focus footer as mapped, in either quote style", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-19"], {
        plan: [
          topicRow("Week 1", '<p>Topic 1</p><p data-sdg-focus="true"><strong>SDG Focus:</strong><br>(4) Quality Education</p>', null),
          topicRow("Weeks 2-19", "<p>Topic 2</p><p data-sdg-focus='true'><strong>SDG Focus:</strong></p>", null),
        ],
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings.some((warning) => warning.id === "topic_sdgs")).toBe(false);
  });
});
