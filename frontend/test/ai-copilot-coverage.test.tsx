import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
import type { GenerationEvent } from "@/modules/syllabus/types/ai";
import type { ProgramOutcome } from "@/shared/types/template";

const baseProps = {
  activeSection: undefined,
  selectedProgramOutcomes: [{} as ProgramOutcome],
  fullDraftInstruction: "",
  onFullDraftInstructionChange: vi.fn(),
  isGeneratingFull: false,
  generationProgress: null,
  generationEvents: [],
  scopeOptions: [],
  selectedSectionIds: [],
  onSelectedSectionIdsChange: vi.fn(),
  pendingSectionCount: 0,
  onGenerateFullDraft: vi.fn(async () => true),
  onReviewSuggestions: vi.fn(),
  onAcceptAllPending: vi.fn(),
  clarificationPrompt: null,
  unfulfilledFacets: undefined,
  failureMessage: null,
  latestRequest: null,
  draftWarnings: [],
};

describe("AICopilotPanel term coverage", () => {
  it("warns and sends a complete missing-week instruction in one click", () => {
    const onInstruction = vi.fn();
    const onGenerate = vi.fn(async () => true);
    render(
      <AICopilotPanel
        {...baseProps}
        onFullDraftInstructionChange={onInstruction}
        onGenerateFullDraft={onGenerate}
        draftWarnings={[{
          id: "schedule",
          title: "Schedule is short of the term",
          detail: "18 of 19 weeks are scheduled. Week 19 is not covered.",
          action: {
            label: "Adjust schedule",
            instruction: "Add a row for Week 19 about a practical application of the course topics.",
            request: { kind: "schedule_fit", termWeeks: 19, normalizeCare: true },
          },
        }]}
      />,
    );

    expect(screen.getByText("Schedule is short of the term")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Adjust schedule/i }));

    const expected = "Add a row for Week 19 about a practical application of the course topics.";
    expect(onInstruction).toHaveBeenCalledWith(expected);
    expect(onGenerate).toHaveBeenCalledWith(expected, {
      structuredRequest: { kind: "schedule_fit", termWeeks: 19, normalizeCare: true },
      ignoreSelection: true,
    });
  });

  it("runs the SDG-only pipeline straight from the topic SDG warning action", () => {
    const onInstruction = vi.fn();
    const onGenerate = vi.fn(async () => true);
    const instruction = "Add applicable SDGs to every topic in the learning_plan without changing the topic text.";
    render(
      <AICopilotPanel
        {...baseProps}
        onFullDraftInstructionChange={onInstruction}
        onGenerateFullDraft={onGenerate}
        draftWarnings={[{
          id: "topic_sdgs",
          title: "No topic SDGs mapped",
          detail: "2 topics across 1 section have no SDG mapped.",
          action: { label: "Map SDGs", instruction },
        }]}
      />,
    );

    expect(screen.getByText("No topic SDGs mapped")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Map SDGs" }));
    expect(onInstruction).toHaveBeenCalledWith(instruction);
    // No structured request: the existing Auto/Scope routing handles it.
    expect(onGenerate).toHaveBeenCalledWith(instruction, undefined);
  });

  it("runs the empty-cells warning as a bounded multi-section segment", () => {
    const onInstruction = vi.fn();
    const onGenerate = vi.fn(async () => true);
    const sections = [
      "course_outcomes",
      "learning_plan",
      "course_assessment_measures",
      "continuous_quality_improvement_measures",
    ];
    const instruction = "Fill every empty cell in Course Outcomes, Learning Plan, Course Assessment Measures and Continuous Quality Improvement Measures without changing existing content.";
    render(
      <AICopilotPanel
        {...baseProps}
        onFullDraftInstructionChange={onInstruction}
        onGenerateFullDraft={onGenerate}
        draftWarnings={[{
          id: "empty_fields",
          title: "Empty cells remain",
          detail: "37 empty cells across 4 sections.",
          action: { label: "Fill empty cells", instruction, sections },
        }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Fill empty cells/i }));
    expect(onInstruction).toHaveBeenCalledWith(instruction);
    // Exact-args assertion also proves Auto scope is bypassed: the one call
    // carries only includeKeys, with no ignoreSelection or structuredRequest.
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(onGenerate).toHaveBeenCalledWith(instruction, { includeKeys: sections });
  });

  it("scopes a single-section empty-cells warning to its own key", () => {
    const onGenerate = vi.fn(async () => true);
    const instruction = "Fill every empty cell in Course Assessment Measures without changing existing content.";
    render(
      <AICopilotPanel
        {...baseProps}
        onGenerateFullDraft={onGenerate}
        draftWarnings={[{
          id: "empty_fields",
          title: "Empty cells remain",
          detail: "1 empty cell across 1 section.",
          action: { label: "Fill empty cells", instruction, sections: ["course_assessment_measures"] },
        }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Fill empty cells/i }));
    expect(onGenerate).toHaveBeenCalledWith(instruction, { includeKeys: ["course_assessment_measures"] });
  });

  it("shows no coverage warning when the plan reaches the term", () => {
    render(<AICopilotPanel {...baseProps} draftWarnings={[]} />);
    expect(screen.queryByText("Schedule is short of the term")).toBeNull();
    expect(screen.queryByRole("button", { name: /Add Week/i })).toBeNull();
  });

  it("shows Thinking until the backend reports progress", () => {
    const { rerender } = render(<AICopilotPanel {...baseProps} isGeneratingFull />);

    expect(screen.getByText("Thinking")).toBeTruthy();
    expect(screen.queryByText("Analyzing course scope and outcomes")).toBeNull();
    expect(screen.queryByText("Scanning library references")).toBeNull();

    rerender(
      <AICopilotPanel
        {...baseProps}
        isGeneratingFull
        generationProgress={{
          steps: ["outcomes", "references"],
          done: ["metadata"],
          current: "outcomes",
          total: 2,
        }}
      />,
    );

    expect(screen.queryByText("Thinking")).toBeNull();
    expect(screen.getByText("Aligning course and program outcomes")).toBeTruthy();
    expect(screen.getByText("Verifying library references")).toBeTruthy();
  });

  it("drops the review prompt once no suggestions are pending", () => {
    const done: GenerationEvent[] = [
      { at: "2026-10-28T00:00:00.000Z", type: "done", message: "done" },
    ];
    const { rerender } = render(
      <AICopilotPanel {...baseProps} generationEvents={done} pendingSectionCount={1} />,
    );
    expect(screen.getByText(/Review the suggestions below/)).toBeTruthy();

    rerender(<AICopilotPanel {...baseProps} generationEvents={done} pendingSectionCount={0} />);
    expect(screen.queryByText(/Review the suggestions below/)).toBeNull();
  });

  it("pages through warnings and dismisses the active card", () => {
    const warnings = [
      { id: "schedule" as const, title: "Schedule is short of the term", detail: "18 of 19 weeks are scheduled.", action: { label: "Add Week 19", instruction: "Add a row for Week 19." } },
      { id: "empty_fields" as const, title: "Empty cells remain", detail: "12 empty cells across 2 sections.", action: { label: "Fill empty cells", instruction: "Fill every empty cell." } },
      { id: "references" as const, title: "No references added", detail: "The references section is empty.", action: { label: "Add references", instruction: "Add references." } },
    ];
    render(<AICopilotPanel {...baseProps} draftWarnings={warnings} />);

    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(screen.getByText("Schedule is short of the term")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next warning" }));
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(screen.getByText("Empty cells remain")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss Empty cells remain warning" }));
    expect(screen.getByText("2 of 2")).toBeTruthy();
    expect(screen.getByText("No references added")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Previous warning" }));
    expect(screen.getByText("Schedule is short of the term")).toBeTruthy();
  });
});
