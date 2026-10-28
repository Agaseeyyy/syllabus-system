import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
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
  scheduleCoverage: null,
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
        scheduleCoverage={{ coveredThrough: 18, termWeeks: 19, missingWeeks: [19], overTerm: false }}
      />,
    );

    expect(screen.getByText("Schedule is short of the term")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Add Week 19/i }));

    const expected = "Add a row for Week 19 about a practical application of the course topics.";
    expect(onInstruction).toHaveBeenCalledWith(expected);
    expect(onGenerate).toHaveBeenCalledWith(expected);
  });

  it("shows no coverage warning when the plan reaches the term", () => {
    render(
      <AICopilotPanel
        {...baseProps}
        scheduleCoverage={{ coveredThrough: 19, termWeeks: 19, missingWeeks: [], overTerm: false }}
      />,
    );
    expect(screen.queryByText("Schedule is short of the term")).toBeNull();
    expect(screen.queryByRole("button", { name: /Add Week/i })).toBeNull();
  });
});
