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

it("shows one compact target at a time without explanatory copy", () => {
  render(<SelectedBookOverrideCard question={question} onAnswer={vi.fn()} />);
  expect(screen.getByText("Unsupported selected books")).toBeTruthy();
  expect(screen.getByText("1 / 2")).toBeTruthy();
  expect(screen.getByText("Weeks 13-14")).toBeTruthy();
  expect(screen.getByText("HTML (2023)")).toBeTruthy();
  expect(screen.queryByText("Week 17")).toBeNull();
  expect(screen.getAllByRole("button", { name: /Add as reference/i }).length).toBe(1);
  expect(screen.queryByRole("button", { name: /in the draft/i })).toBeNull();
  expect(screen.queryByText(/Reviewed for these weeks/)).toBeNull();
  expect(screen.queryByText(/explicit instructor override/)).toBeNull();
});

it("navigates to the current target without answering the clarification", () => {
  const onAnswer = vi.fn();
  const onViewTarget = vi.fn();
  render(
    <SelectedBookOverrideCard
      question={question}
      onAnswer={onAnswer}
      onViewTarget={onViewTarget}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "View Weeks 13-14 in the draft" }));
  expect(onViewTarget).toHaveBeenCalledWith(targets[0]);
  expect(onAnswer).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Next target" }));
  fireEvent.click(screen.getByRole("button", { name: "View Week 17 in the draft" }));
  expect(onViewTarget).toHaveBeenLastCalledWith(targets[1]);
  expect(onAnswer).not.toHaveBeenCalled();
});

it("pages with arrows and numbered buttons and sends the target on the current page", () => {
  const onAnswer = vi.fn();
  const onViewTarget = vi.fn();
  render(
    <SelectedBookOverrideCard
      question={question}
      onAnswer={onAnswer}
      onViewTarget={onViewTarget}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Next target" }));
  expect(screen.getByText("2 / 2")).toBeTruthy();
  expect(screen.getByText("Week 17")).toBeTruthy();
  expect(screen.queryByText("Weeks 13-14")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /Add as reference/i }));
  expect(onAnswer).toHaveBeenLastCalledWith("include_anyway", targets[1]);

  fireEvent.click(screen.getByRole("button", { name: /Move to additional/i }));
  expect(onAnswer).toHaveBeenLastCalledWith("move_to_additional", targets[1]);

  fireEvent.click(screen.getByRole("button", { name: "Show Weeks 13-14" }));
  expect(screen.getByText("1 / 2")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Don't include/i }));
  expect(onAnswer).toHaveBeenLastCalledWith("exclude", targets[0]);
  expect(onViewTarget).not.toHaveBeenCalled();
});

it("windows the numbered pager for long lists", () => {
  const many = Array.from({ length: 10 }, (_, index) => ({
    rowIndex: index,
    week: `Week ${index + 1}`,
    bookIds: [`book-${index + 1}`],
    titles: { [`book-${index + 1}`]: `Book ${index + 1}` },
  })) satisfies SelectedBookOverrideTarget[];
  const longQuestion: AiClarification = {
    ...question,
    bookIds: many.flatMap(target => target.bookIds),
    targets: many,
  };
  render(<SelectedBookOverrideCard question={longQuestion} onAnswer={vi.fn()} />);
  expect(screen.getByText("1 / 10")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /^Show / })).toHaveLength(3);
  expect(screen.getAllByText("…")).toHaveLength(1);
  const pageTen = screen.getByRole("button", { name: "Show Week 10" });
  fireEvent.click(pageTen);
  expect(screen.getByText("10 / 10")).toBeTruthy();
  expect(screen.getByText("Book 10")).toBeTruthy();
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
      onViewSelectedBookTarget={vi.fn()}
    />,
  );
  expect(screen.getByText("Unsupported selected books")).toBeTruthy();
  expect(screen.getByRole("button", { name: "View Weeks 13-14 in the draft" })).toBeTruthy();
  expect(screen.queryByText("Not all selected books could be included")).toBeNull();
});
