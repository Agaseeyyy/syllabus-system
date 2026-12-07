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
      instruction: "Adjust only the existing topics in the learning plan so the schedule covers Weeks 1 to 19 and the CARE weeks sit at Weeks 10 and 19; shift week ranges only, do not change content or add rows.",
      request: { kind: "schedule_fit", termWeeks: 19, normalizeCare: true },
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
    // The bibliography card leads the content warnings so it is not read as a
    // fill that missed references (it owns its own action).
    expect(warnings.map((warning) => warning.id)).toEqual(["references", "empty_fields"]);
    expect(warnings[0].action?.label).toBe("Add references");
    expect(warnings[0].action?.instruction).toBe("Generate a complete reference list for this course from the library catalog.");
    expect(warnings[1].detail).toBe("1 empty cell across 1 section.");
    expect(warnings[1].action?.label).toBe("Fill empty cells");
    expect(warnings[1].action?.instruction).toBe("Fill every empty cell in learning_plan without changing existing content.");
  });

  it("keeps all four categories in schedule, reference, empty, SDG order", () => {
    const warnings = computeCopilotWarnings({
      contents: contents(["Week 1", "Weeks 2-18"], {
        plan: [topicRow("Week 1", "", null), topicRow("Weeks 2-18", "Topic 2", null)],
        references: "",
      }),
      structure,
      termWeeks: 19,
    });
    expect(warnings.map((warning) => warning.id)).toEqual(["schedule", "references", "empty_fields", "topic_sdgs"]);
  });

  it("returns nothing when the draft is complete, mapped and on term", () => {
    const warnings = computeCopilotWarnings({ contents: contents(["Week 1", "Weeks 2-19"]), structure, termWeeks: 19 });
    expect(warnings).toEqual([]);
  });
});

describe("empty-cells instruction names every affected section", () => {
  /** Labeled loops in template order; no confirmed plan/SDG semantics, so only empty_fields fires. */
  const sectionsStructure = {
    loops: [
      { name: "course_outcomes", label: "Course Outcomes", fields: [{ name: "indicator" }] },
      { name: "learning_plan", label: "Learning Plan", fields: [{ name: "topic" }] },
      { name: "grading_system", label: "Grading System", fields: [{ name: "scheme" }] },
      { name: "extra_section", label: "Extra Section", fields: [{ name: "value" }] },
      { name: "clean_section", label: "Clean Section", fields: [{ name: "value" }] },
    ],
  } as unknown as TemplateStructure;

  const emptyRows = (count: number, field: string) =>
    Array.from({ length: count }, () => ({ [field]: "" }));

  const warn = (draft: SyllabusContents) =>
    computeCopilotWarnings({ contents: draft, structure: sectionsStructure, termWeeks: null });

  it("keeps the exact single-section instruction (regression)", () => {
    const warnings = warn({ course_outcomes: emptyRows(1, "indicator") } as SyllabusContents);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      id: "empty_fields",
      detail: "1 empty cell across 1 section.",
      action: {
        label: "Fill empty cells",
        instruction: "Fill every empty cell in Course Outcomes without changing existing content.",
        sections: ["course_outcomes"],
      },
    });
  });

  it("names both sections in template order for the live 7 + 28 case", () => {
    const warnings = warn({
      course_outcomes: emptyRows(7, "indicator"),
      learning_plan: emptyRows(28, "topic"),
    } as SyllabusContents);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      id: "empty_fields",
      detail: "35 empty cells across 2 sections.",
      action: {
        label: "Fill empty cells",
        instruction: "Fill every empty cell in Course Outcomes and Learning Plan without changing existing content.",
        sections: ["course_outcomes", "learning_plan"],
      },
    });
  });

  it("names all three sections naturally", () => {
    const warnings = warn({
      course_outcomes: emptyRows(1, "indicator"),
      learning_plan: emptyRows(1, "topic"),
      grading_system: emptyRows(1, "scheme"),
    } as SyllabusContents);
    expect(warnings[0].action?.instruction).toBe(
      "Fill every empty cell in Course Outcomes, Learning Plan and Grading System without changing existing content.",
    );
  });

  it("names every affected section beyond three", () => {
    const warnings = warn({
      course_outcomes: emptyRows(1, "indicator"),
      learning_plan: emptyRows(1, "topic"),
      grading_system: emptyRows(1, "scheme"),
      extra_section: emptyRows(1, "value"),
    } as SyllabusContents);
    expect(warnings[0].detail).toBe("4 empty cells across 4 sections.");
    expect(warnings[0].action?.instruction).toBe(
      "Fill every empty cell in Course Outcomes, Learning Plan, Grading System and Extra Section without changing existing content.",
    );
  });

  it("does not name sections whose cells are all filled", () => {
    const warnings = warn({
      course_outcomes: emptyRows(1, "indicator"),
      learning_plan: [{ topic: "Week 1 lecture" }],
      grading_system: emptyRows(1, "scheme"),
      clean_section: [{ value: "Done" }],
    } as SyllabusContents);
    expect(warnings[0].detail).toBe("2 empty cells across 2 sections.");
    expect(warnings[0].action?.instruction).toBe(
      "Fill every empty cell in Course Outcomes and Grading System without changing existing content.",
    );
  });
});

describe("empty scalar variables and scoped action keys", () => {
  /** Two loops followed by scalar variables, in template order. */
  const variableStructure = {
    loops: [
      { name: "course_outcomes", label: "Course Outcomes", fields: [{ name: "indicator" }] },
      { name: "learning_plan", label: "Learning Plan", fields: [{ name: "topic" }] },
    ],
    variables: [
      { name: "course_assessment_measures", label: "Course Assessment Measures" },
      { name: "continuous_quality_improvement_measures", label: "Continuous Quality Improvement Measures" },
      { name: "filled_scalar", label: "Filled Scalar" },
      { name: "suggested_additional_references", semantic: { id: "refs", role: "references", confirmed: true } },
      { name: "locked_scalar", label: "Locked Scalar", locked: true },
      { name: "show_hidden_scalar", label: "Hidden Scalar" },
      { name: "disabled_scalar", label: "Disabled Scalar", aiConfig: { enabled: false } },
    ],
  } as unknown as TemplateStructure;

  const emptyRows = (count: number, field: string) =>
    Array.from({ length: count }, () => ({ [field]: "" }));

  const warn = (draft: SyllabusContents) =>
    computeCopilotWarnings({ contents: draft, structure: variableStructure, termWeeks: null });

  /** Values that must never enter the empty-cell count. */
  const ignoredScalars = {
    course_assessment_measures: "Already written",
    filled_scalar: "Already written",
    continuous_quality_improvement_measures: "Already written",
    suggested_additional_references: "",
    locked_scalar: "",
    show_hidden_scalar: "",
    disabled_scalar: "",
  };

  it("counts an empty scalar as one cell and one section, and names it", () => {
    const warnings = warn({
      ...ignoredScalars,
      course_outcomes: emptyRows(1, "indicator"),
      course_assessment_measures: "",
    } as SyllabusContents);
    expect(warnings.find((warning) => warning.id === "empty_fields")).toEqual({
      id: "empty_fields",
      title: "Empty cells remain",
      detail: "2 empty cells across 2 sections.",
      action: {
        label: "Fill empty cells",
        instruction: "Fill every empty cell in Course Outcomes and Course Assessment Measures without changing existing content.",
        sections: ["course_outcomes", "course_assessment_measures"],
      },
    });
  });

  it("carries loop and scalar keys in structure order for the live four-section case", () => {
    const warnings = warn({
      ...ignoredScalars,
      course_outcomes: emptyRows(7, "indicator"),
      learning_plan: emptyRows(28, "topic"),
      course_assessment_measures: "",
      continuous_quality_improvement_measures: "",
    } as SyllabusContents);
    const empty = warnings.find((warning) => warning.id === "empty_fields");
    expect(empty?.detail).toBe("37 empty cells across 4 sections.");
    // Every affected label travels in the instruction; the action also keeps
    // the exact keys so the backend never has to infer a summarised "others".
    expect(empty?.action?.instruction).toBe(
      "Fill every empty cell in Course Outcomes, Learning Plan, Course Assessment Measures and Continuous Quality Improvement Measures without changing existing content.",
    );
    expect(empty?.action?.sections).toEqual([
      "course_outcomes",
      "learning_plan",
      "course_assessment_measures",
      "continuous_quality_improvement_measures",
    ]);
  });

  it("scopes a lone empty scalar to its own key", () => {
    const warnings = warn({ ...ignoredScalars, course_assessment_measures: "" } as SyllabusContents);
    expect(warnings.find((warning) => warning.id === "empty_fields")?.action).toEqual({
      label: "Fill empty cells",
      instruction: "Fill every empty cell in Course Assessment Measures without changing existing content.",
      sections: ["course_assessment_measures"],
    });
  });

  it("ignores filled, references-role, locked, show_ and disabled variables", () => {
    const warnings = warn({
      course_outcomes: [{ indicator: "Done" }],
      learning_plan: [{ topic: "Done" }],
      ...ignoredScalars,
    } as SyllabusContents);
    expect(warnings.some((warning) => warning.id === "empty_fields")).toBe(false);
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
