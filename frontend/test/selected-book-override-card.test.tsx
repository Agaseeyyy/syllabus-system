// @vitest-environment node
import "./jsdom-env";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { SelectedBookOverrideCard } from "@/modules/syllabus/components/ai-copilot/selected-book-override-card";
import { AICopilotPanel } from "@/modules/syllabus/components/ai-copilot/ai-copilot-panel";
import type { AiClarification, SelectedBookOverrideTarget } from "@/modules/syllabus/types/ai";

afterEach(cleanup);

const targets: SelectedBookOverrideTarget[] = [
  { rowIndex: 8, week: "Weeks 13-14", bookIds: ["html"], titles: { html: "HTML (2023)" } },
  { rowIndex: 10, week: "Week 17", bookIds: ["git"], titles: { git: "Beginning Git and GitHub" } },
];

const question: AiClarification = {
  kind: "unsupported_selection",
  bookIds: ["html", "git"],
  supportedBookIds: [],
  reason: "requested_addition_count_unmet",
  options: ["exclude", "move_to_additional", "include_anyway"],
  titles: { html: "HTML (2023)", git: "Beginning Git and GitHub" },
  selectionSource: "instructor",
  targets,
};

it("renders one compact row per target from proposal metadata", () => {
  render(<SelectedBookOverrideCard question={question} onAnswer={vi.fn()} />);
  expect(screen.getByText("Unsupported selected books")).toBeTruthy();
  expect(screen.getByText(/Weeks 13-14/)).toBeTruthy();
  expect(screen.getByText(/HTML \(2023\) · not supported/)).toBeTruthy();
  expect(screen.getByText(/Week 17/)).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /Add as reference/i }).length).toBe(2);
});

it("sends the exact target for each of the three actions", () => {
  const onAnswer = vi.fn();
  render(<SelectedBookOverrideCard question={question} onAnswer={onAnswer} />);
  fireEvent.click(screen.getAllByRole("button", { name: /Add as reference/i })[0]);
  expect(onAnswer).toHaveBeenLastCalledWith("include_anyway", targets[0]);
  fireEvent.click(screen.getAllByRole("button", { name: /Move to additional/i })[1]);
  expect(onAnswer).toHaveBeenLastCalledWith("move_to_additional", targets[1]);
  fireEvent.click(screen.getAllByRole("button", { name: /Don't include/i })[0]);
  expect(onAnswer).toHaveBeenLastCalledWith("exclude", targets[0]);
});

it("hides locally answered and persisted targets without hiding the others", () => {
  const answered: AiClarification = {
    ...question,
    answers: [{ rowIndex: 10, bookIds: ["git"], option: "move_to_additional" }],
  };
  render(<SelectedBookOverrideCard question={answered} resolvedKeys={["8|html"]} onAnswer={vi.fn()} />);
  expect(screen.queryByText(/Weeks 13-14/)).toBeNull();
  expect(screen.queryByText(/Week 17/)).toBeNull();
});

it("renders nothing when the question has no targets", () => {
  const globalQuestion: AiClarification = {
    kind: "unsupported_selection",
    bookIds: ["html"],
    supportedBookIds: [],
    reason: "requested_addition_count_unmet",
    options: ["exclude", "move_to_additional", "include_anyway"],
  };
  const { container } = render(<SelectedBookOverrideCard question={globalQuestion} onAnswer={vi.fn()} />);
  expect(container.textContent).toBe("");
});

it("uses the compact block instead of the global card in the copilot panel", () => {
  render(
    <AICopilotPanel
      selectedProgramOutcomes={[]}
      fullDraftInstruction=""
      onFullDraftInstructionChange={vi.fn()}
      isGeneratingFull={false}
      selectedSectionIds={[]}
      onSelectedSectionIdsChange={vi.fn()}
      pendingSectionCount={0}
      onGenerateFullDraft={vi.fn()}
      onReviewSuggestions={vi.fn()}
      onAcceptAllPending={vi.fn()}
      clarification={question}
      onAnswerClarification={vi.fn()}
      selectedBookOverride={question}
      resolvedOverrideKeys={[]}
      onAnswerSelectedBookOverride={vi.fn()}
    />,
  );
  expect(screen.getByText("Unsupported selected books")).toBeTruthy();
  expect(screen.queryByText("Not all selected books could be included")).toBeNull();
});
