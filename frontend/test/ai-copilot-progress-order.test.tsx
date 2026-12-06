import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
import type { GenerationProgress } from "@/modules/syllabus/types/ai";
import type { ProgramOutcome } from "@/shared/types/template";

afterEach(cleanup);

const baseProps = {
  activeSection: undefined,
  selectedProgramOutcomes: [{} as ProgramOutcome],
  fullDraftInstruction: "",
  onFullDraftInstructionChange: vi.fn(),
  isGeneratingFull: true,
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

const steps = ["outcomes", "learning_plan", "course_outline", "assessment", "references"];

function progress(overrides: Partial<GenerationProgress>): GenerationProgress {
  return {
    steps,
    done: [],
    current: null,
    total: steps.length,
    ...overrides,
  };
}

it("keeps a later completed chunk queued while an earlier step is active", () => {
  render(
    <AICopilotPanel
      {...baseProps}
      generationProgress={progress({
        done: ["outcomes", "learning_plan", "course_outline", "references"],
        current: "assessment",
        detail: "Generating assessment tasks",
      })}
    />,
  );

  const referencesRow = screen.getByText("Verifying library references").closest("li");
  expect(referencesRow?.textContent).toContain("queued");
  expect(referencesRow?.textContent).not.toContain("completed");
  expect(referencesRow?.getAttribute("aria-current")).toBeNull();
  expect(screen.getByText("3/5 steps")).toBeTruthy();
});

it("shows every step completed once the run finishes", () => {
  render(
    <AICopilotPanel
      {...baseProps}
      generationProgress={progress({
        done: steps,
        current: null,
      })}
    />,
  );

  const referencesRow = screen.getByText("Verifying library references").closest("li");
  expect(referencesRow?.textContent).toContain("completed");
  expect(screen.getByText("5/5 steps")).toBeTruthy();
  expect(screen.getByText("Completed")).toBeTruthy();
  expect(screen.getByText("Finishing…")).toBeTruthy();
  expect(screen.queryByText(/^\d+s$/)).toBeNull();
});

it("shows ETA instead of elapsed time during generation", () => {
  const startMs = 1_700_000_000_000;
  render(
    <AICopilotPanel
      {...baseProps}
      generationProgress={progress({
        done: ["outcomes"],
        current: "learning_plan",
      })}
      generationTiming={{
        startedAt: startMs,
        serverNow: startMs + 15_000,
        phases: [
          {
            name: "section.outcomes",
            startedAt: new Date(startMs).toISOString(),
            endedAt: new Date(startMs + 15_000).toISOString(),
            ms: 15_000,
            status: "fulfilled",
          },
        ],
      }}
    />,
  );

  expect(screen.getByText(/left$/)).toBeTruthy();
  expect(screen.queryByText(/^\d+s$/)).toBeNull();
});
