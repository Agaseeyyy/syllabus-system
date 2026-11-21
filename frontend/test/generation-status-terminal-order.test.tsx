// @vitest-environment node
import "./jsdom-env";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { GenerationStatus } from "@/modules/syllabus/components/ai-copilot/generation-status";
import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
import type { ProgramOutcome } from "@/shared/types/template";

afterEach(cleanup);

const conflictPrompt = "The instruction reads as a learning_plan-only change, but you chose a full-syllabus regeneration. Choose either the learning_plan-only change or a full regeneration.";
const failedEvent = { at: "2026-11-21T00:00:00Z", type: "failed" as const, message: conflictPrompt };
const terminalClarification = {
  kind: "full_mode_conflict" as const,
  action: {
    type: "full_mode_conflict" as const,
    routedKeys: ["learning_plan"],
    instruction: "reword the topic for week 3",
  },
};

// §72 — terminal clarification owns the surface: one card, no raw failure,
// no busy narration, even when the stale failed event + failureMessage exist.
it("renders only the clarification card for a terminal clarification state", () => {
  render(
    <GenerationStatus
      events={[failedEvent]}
      clarificationPrompt={conflictPrompt}
      terminalClarification={terminalClarification}
      onResolveTerminalClarification={vi.fn()}
      failureMessage={conflictPrompt}
      isBusy
    />,
  );
  const alerts = screen.getAllByRole("alert");
  expect(alerts).toHaveLength(1);
  expect(alerts[0].textContent).toContain("Clarification needed:");
  expect(alerts[0].textContent).toContain("learning_plan-only change");
  expect(screen.getByRole("button", { name: "Continue as learning_plan change" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Continue as full regeneration" })).toBeTruthy();
  // No progress narration and no second (red) failure card.
  expect(screen.queryByText(/The system reads course details/)).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

// Control: without a clarification descriptor the plain red failure is
// unchanged (the rule must not swallow ordinary failures).
it("still renders the plain destructive failure card when no clarification exists", () => {
  render(
    <GenerationStatus
      events={[failedEvent]}
      failureMessage="Generation failed. Try again."
    />,
  );
  const alerts = screen.getAllByRole("alert");
  expect(alerts).toHaveLength(1);
  expect(alerts[0].textContent).toContain("Generation failed. Try again.");
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.queryByText("Clarification needed:")).toBeNull();
});

const panelProps = {
  activeSection: undefined,
  selectedProgramOutcomes: [{} as ProgramOutcome],
  fullDraftInstruction: "reword the topic for week 3",
  onFullDraftInstructionChange: vi.fn(),
  isGeneratingFull: false,
  generationEvents: [failedEvent],
  scopeOptions: [],
  selectedSectionIds: [],
  onSelectedSectionIdsChange: vi.fn(),
  pendingSectionCount: 0,
  onGenerateFullDraft: vi.fn(async () => true),
  onReviewSuggestions: vi.fn(),
  onAcceptAllPending: vi.fn(),
  clarificationPrompt: conflictPrompt,
  terminalClarification,
  onResolveTerminalClarification: vi.fn(),
  failureMessage: conflictPrompt,
  latestRequest: "reword the topic for week 3",
  draftWarnings: [],
  generationProgress: { steps: ["learning_plan"], done: [], active: "learning_plan" } as never,
};

// §72 — once the job is terminal the progress panel must be gone. The hook
// clears isGenerating; the panel keys its step list off that same flag.
it("suppresses the Generating progress panel for a terminal clarification", () => {
  render(<AICopilotPanel {...panelProps} />);
  expect(screen.getByText(/Clarification needed:/)).toBeTruthy();
  expect(screen.queryByText("Generating syllabus update")).toBeNull();
  expect(screen.queryByText("Learning plan")).toBeNull();
});

it("does show the progress panel while the job is genuinely busy", () => {
  render(<AICopilotPanel {...panelProps} isGeneratingFull clarificationPrompt={null} terminalClarification={null} />);
  expect(screen.getByText("Generating syllabus update")).toBeTruthy();
});
