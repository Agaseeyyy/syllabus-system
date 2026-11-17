// @vitest-environment node
import "./jsdom-env";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { GenerationStatus } from "@/modules/syllabus/components/ai-copilot/generation-status";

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
