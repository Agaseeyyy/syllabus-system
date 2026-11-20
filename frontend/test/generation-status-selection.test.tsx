// @vitest-environment node
import "./jsdom-env";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GenerationStatus } from "@/modules/syllabus/components/ai-copilot/generation-status";
import type { TerminalClarificationChoice } from "@/modules/syllabus/types/ai";

afterEach(cleanup);

it("does not render reference-evidence/gaps events after generation", () => {
  render(<GenerationStatus events={[
    { at: "1", type: "citation_selection", message: "One selected book was not found." },
    { at: "2", type: "grounding_gap", message: "One week needs review." },
    { at: "3", type: "done", message: "Complete." },
  ]} />);
  expect(screen.queryByText("Review reference evidence and gaps")).toBeNull();
  expect(screen.queryByText("One selected book was not found.")).toBeNull();
  expect(screen.queryByText("One week needs review.")).toBeNull();
  // The terminal success banner is still shown.
  expect(screen.getByRole("status")).toBeTruthy();
});

// handoff §50 — PROMPT-ONLY terminal clarification choice buttons.
const fullModeClarification = {
  kind: "full_mode_conflict" as const,
  action: {
    type: "full_mode_conflict" as const,
    routedKeys: ["suggested_additional_references"],
    instruction: "Add the selected books to Suggested Additional References.",
  },
};
const scopeClarification = {
  kind: "scope_conflict" as const,
  action: {
    type: "scope_conflict" as const,
    requestedKeys: ["course_outcomes"],
    currentSelection: ["notes"],
  },
};

it("renders both fix-it buttons for a full_mode_conflict and dispatches the chosen rerun", () => {
  const onResolve = vi.fn();
  render(
    <GenerationStatus
      events={[{ at: "1", type: "failed", message: "conflict" }]}
      clarificationPrompt="The instruction reads as a suggested_additional_references-only change."
      terminalClarification={fullModeClarification}
      onResolveTerminalClarification={onResolve}
    />,
  );
  expect(screen.getByRole("alert")).toBeTruthy();
  const narrow = screen.getByRole("button", { name: "Continue as suggested_additional_references change" });
  const full = screen.getByRole("button", { name: "Continue as full regeneration" });
  expect(narrow).toBeTruthy();
  expect(full).toBeTruthy();
  fireEvent.click(narrow);
  expect(onResolve).toHaveBeenCalledTimes(1);
  expect(onResolve.mock.calls[0][0]).toEqual({
    kind: "full_mode_conflict", intent: "narrow", action: fullModeClarification.action,
  } satisfies TerminalClarificationChoice);
  fireEvent.click(full);
  expect(onResolve.mock.calls[1][0]).toEqual({
    kind: "full_mode_conflict", intent: "full", action: fullModeClarification.action,
  });
});

it("renders both fix-it buttons for a scope_conflict", () => {
  const onResolve = vi.fn();
  render(
    <GenerationStatus
      events={[{ at: "1", type: "failed", message: "conflict" }]}
      clarificationPrompt="The request targets course_outcomes, but the current selection is notes."
      terminalClarification={scopeClarification}
      onResolveTerminalClarification={onResolve}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Change selection to course_outcomes" }));
  fireEvent.click(screen.getByRole("button", { name: "Add course_outcomes to my selection" }));
  expect(onResolve.mock.calls.map((call) => call[0].intent)).toEqual(["change_selection", "add_to_selection"]);
});

it("disables the fix-it buttons while a job is busy", () => {
  render(
    <GenerationStatus
      events={[{ at: "1", type: "failed", message: "conflict" }]}
      clarificationPrompt="conflict"
      terminalClarification={scopeClarification}
      onResolveTerminalClarification={vi.fn()}
      isBusy
    />,
  );
  for (const button of screen.getAllByRole("button")) {
    expect((button as HTMLButtonElement).disabled).toBe(true);
  }
});

it("renders plain alert text with no buttons for an unknown or absent clarification kind", () => {
  const onResolve = vi.fn();
  const { unmount } = render(
    <GenerationStatus
      events={[{ at: "1", type: "failed", message: "conflict" }]}
      clarificationPrompt="Which section did you mean?"
      onResolveTerminalClarification={onResolve}
    />,
  );
  expect(screen.getByRole("alert").textContent).toContain("Which section did you mean?");
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  unmount();
  render(
    <GenerationStatus
      events={[{ at: "1", type: "failed", message: "conflict" }]}
      clarificationPrompt="Which section did you mean?"
      terminalClarification={{ kind: "unknown_kind" as never, action: { type: "unknown_kind" } as never }}
      onResolveTerminalClarification={onResolve}
    />,
  );
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(onResolve).not.toHaveBeenCalled();
});

// §63 — ALREADY_SATISFIED is a neutral outcome, not a red failure.
it("renders ALREADY_SATISFIED as a neutral info card with no action buttons", () => {
  render(
    <GenerationStatus
      events={[{ at: "1", type: "failed", message: "Already satisfied: 3 requested books are already cited in Suggested Additional References. No changes were needed." }]}
      reasonCode="ALREADY_SATISFIED"
      failureMessage="Already satisfied: 3 requested books are already cited in Suggested Additional References. No changes were needed."
    />,
  );
  expect(screen.getByRole("status").textContent).toContain("Already satisfied: 3 requested books");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});
