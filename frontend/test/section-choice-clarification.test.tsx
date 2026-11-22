// @vitest-environment node
import "./jsdom-env";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GenerationStatus } from "@/modules/syllabus/components/ai-copilot/generation-status";
import type {
  SectionChoiceAction,
  TerminalClarification,
  TerminalClarificationChoice,
} from "@/modules/syllabus/types/ai";
import {
  buildTerminalClarificationRerun,
  isKnownTerminalClarification,
} from "@/modules/syllabus/utils/terminal-clarification";

afterEach(cleanup);

const instruction = "reword the topic for week 3";
const message = "Week 3 exists in more than one section. Which did you mean?";
const action: SectionChoiceAction = {
  type: "section_choice",
  instruction,
  message,
  options: [
    { key: "course_outline", label: "Course Outline" },
    { key: "learning_plan", label: "Learning Plan" },
  ],
};
const clarification: TerminalClarification = { kind: "section_choice", action };
const failedEvent = { at: "2026-11-21T00:00:00Z", type: "failed" as const, message };

describe("§73 neutral section_choice card", () => {
  it("renders one clarification card with both section options and no red failure or progress", () => {
    render(
      <GenerationStatus
        events={[failedEvent]}
        clarificationPrompt={message}
        terminalClarification={clarification}
        onResolveTerminalClarification={vi.fn()}
        failureMessage={message}
        reasonCode="SECTION_CHOICE"
        isBusy
      />,
    );
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].textContent).toContain("Clarification needed:");
    expect(alerts[0].textContent).toContain(message);
    expect(screen.getByRole("button", { name: "Course Outline" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Learning Plan" })).toBeTruthy();
    expect(screen.getByRole("group", { name: /choose the section/i })).toBeTruthy();
    // The generic failure/progress surfaces are gone in the same frame.
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Generation failed. Try again.")).toBeNull();
    expect(screen.queryByText(/The system reads course details/)).toBeNull();
  });

  it("each option resolves to its own bounded section choice", () => {
    const onResolve = vi.fn<(choice: TerminalClarificationChoice) => void>();
    render(
      <GenerationStatus
        events={[failedEvent]}
        clarificationPrompt={message}
        terminalClarification={clarification}
        onResolveTerminalClarification={onResolve}
        failureMessage={message}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Course Outline" }));
    fireEvent.click(screen.getByRole("button", { name: "Learning Plan" }));
    expect(onResolve).toHaveBeenCalledTimes(2);
    expect(onResolve.mock.calls.map(([choice]) => choice.kind === "section_choice"
      ? { kind: choice.kind, intent: choice.intent, optionKey: choice.optionKey }
      : null)).toEqual([
      { kind: "section_choice", intent: "select_section", optionKey: "course_outline" },
      { kind: "section_choice", intent: "select_section", optionKey: "learning_plan" },
    ]);
  });
});

describe("§73 linked-update warning is retained", () => {
  it("still renders the post-edit alignment warning beside a completed summary", () => {
    const onApply = vi.fn();
    render(
      <GenerationStatus
        events={[{ at: "2026-11-21T00:00:00Z", type: "done", message: "Draft completed." }]}
        hasPendingSuggestions
        linkedUpdates={[{
          action: "update_detail",
          sourceSection: "learning_plan", sourceLabel: "Learning Plan",
          targetSection: "course_outline", targetLabel: "Course Outline",
          rows: [{ label: "Weeks 2-3", topic: "Computer Systems and Data Representation" }],
        }]}
        onApplyLinkedUpdate={onApply}
        onDismissLinkedUpdate={vi.fn()}
      />,
    );
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("Course Outline is out of step with Learning Plan");
    expect(screen.getByRole("button", { name: /Update 1 row/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Update 1 row/ }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });
});

describe("§73 section_choice rerun semantics", () => {
  it("repeats the original instruction as a segment bounded to the clicked section", () => {
    for (const option of action.options) {
      const rerun = buildTerminalClarificationRerun({
        kind: "section_choice", intent: "select_section", action, optionKey: option.key,
      }, "a different latest instruction");
      expect(rerun.instruction).toBe(instruction);
      expect(rerun.runOptions).toEqual({ includeKeys: [option.key] });
      expect(rerun.runOptions.ignoreSelection).toBeUndefined();
    }
  });

  it("falls back to the latest request only when the descriptor carries no instruction", () => {
    const rerun = buildTerminalClarificationRerun({
      kind: "section_choice", intent: "select_section",
      action: { ...action, instruction: null },
      optionKey: "learning_plan",
    }, "latest request");
    expect(rerun.instruction).toBe("latest request");
    expect(rerun.runOptions).toEqual({ includeKeys: ["learning_plan"] });
  });

  it("is a known terminal clarification only with usable options", () => {
    expect(isKnownTerminalClarification(clarification)).toBe(true);
    expect(isKnownTerminalClarification({ kind: "section_choice", action: { ...action, options: [] } })).toBe(false);
    expect(isKnownTerminalClarification(null)).toBe(false);
  });
});

describe("§85 clarification reruns are never Scope Auto", () => {
  it("the full_regeneration rerun sends auto:false alongside ignoreSelection", () => {
    const rerun = buildTerminalClarificationRerun({
      kind: "full_mode_conflict", intent: "full",
      action: {
        type: "full_mode_conflict", routedKeys: ["learning_plan"],
        instruction: "add topic sdgs for the content area",
      },
    }, "add topic sdgs for the content area");
    expect(rerun.runOptions).toEqual({ ignoreSelection: true, auto: false });
  });

  it("the narrow/segment reruns keep auto omitted (the hook derives false from includeKeys)", () => {
    const narrow = buildTerminalClarificationRerun({
      kind: "full_mode_conflict", intent: "narrow",
      action: { type: "full_mode_conflict", routedKeys: ["learning_plan"], instruction: "original" },
    }, null);
    expect(narrow.runOptions).toEqual({ includeKeys: ["learning_plan"] });
    expect(narrow.runOptions.auto).toBeUndefined();
  });
});
