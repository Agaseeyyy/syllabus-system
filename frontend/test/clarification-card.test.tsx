// @vitest-environment node
import "./jsdom-env";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ClarificationCard } from "@/modules/syllabus/components/ai-copilot/clarification-card";
import type { AiClarification } from "@/modules/syllabus/types/ai";

afterEach(cleanup);

const question: AiClarification = {
  kind: "unsupported_selection",
  bookIds: ["unsupported"],
  supportedBookIds: ["supported"],
  reason: "requested_addition_count_unmet",
  options: ["exclude", "move_to_additional"],
  titles: { unsupported: "Unsupported Networking Book" },
};

it("says selected books for a genuine instructor selection", () => {
  render(<ClarificationCard question={question} onAnswer={vi.fn()} />);
  expect(screen.getByText("Not all selected books could be included")).toBeTruthy();
  expect(screen.queryByText("Not all candidate books could be included")).toBeNull();
});

it("says candidate books when no instructor selection exists (live C1 shape)", () => {
  const candidateQuestion: AiClarification = {
    kind: "unsupported_selection",
    bookIds: ["cmu1poagp0c6lf18kcsys135p"],
    supportedBookIds: [],
    reason: "requested_addition_count_unmet",
    options: ["exclude", "move_to_additional", "include_anyway"],
    titles: { cmu1poagp0c6lf18kcsys135p: "Case studies in needs assessment" },
    selectionSource: "candidate",
    noInstructorSelection: true,
  };
  render(<ClarificationCard question={candidateQuestion} onAnswer={vi.fn()} />);
  expect(screen.getByText("Not all candidate books could be included")).toBeTruthy();
  expect(screen.queryByText("Not all selected books could be included")).toBeNull();
  expect(screen.getByText(/No verified citation could be proposed/)).toBeTruthy();
});

it("renders the unsupported book and both fixed options", () => {
  render(<ClarificationCard question={question} onAnswer={vi.fn()} />);
  expect(screen.getByText("Unsupported Networking Book")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Don't include/i })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Move to Suggested Additional References/i })).toBeTruthy();
  expect(screen.getByText(/you can apply it directly/i)).toBeTruthy();
});

it("sends the unsupported book id with the move-to-additional answer", async () => {
  const onAnswer = vi.fn();
  render(<ClarificationCard question={question} onAnswer={onAnswer} />);
  fireEvent.click(screen.getByRole("button", { name: /Move to Suggested Additional References/i }));
  expect(onAnswer).toHaveBeenCalledWith("move_to_additional", ["unsupported"]);
});

it("hides a question already answered locally", () => {
  render(<ClarificationCard question={question} resolvedKeys={["unsupported"]} onAnswer={vi.fn()} />);
  expect(screen.queryByRole("button", { name: /Don't include/i })).toBeNull();
});

it("does not offer the override when the question does not include it", () => {
  render(<ClarificationCard question={question} onAnswer={vi.fn()} />);
  expect(screen.queryByRole("button", { name: /Include anyway/i })).toBeNull();
});

it("renders and sends the third (include_anyway) option only when offered", () => {
  const overrideQuestion: AiClarification = {
    ...question,
    options: ["exclude", "move_to_additional", "include_anyway"],
  };
  const onAnswer = vi.fn();
  render(<ClarificationCard question={overrideQuestion} onAnswer={onAnswer} />);
  const override = screen.getByRole("button", { name: /Include anyway/i });
  expect(override).toBeTruthy();
  expect(screen.getByText(/explicit instructor override/i)).toBeTruthy();
  fireEvent.click(override);
  expect(onAnswer).toHaveBeenCalledWith("include_anyway", ["unsupported"]);
});
