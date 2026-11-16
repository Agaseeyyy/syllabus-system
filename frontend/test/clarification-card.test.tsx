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
