// @vitest-environment node
import "./jsdom-env";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { GenerationStatus } from "@/modules/syllabus/components/ai-copilot/generation-status";

afterEach(cleanup);

it("retains source-selection notices alongside evidence gaps after generation", () => {
  render(<GenerationStatus events={[
    { at: "1", type: "citation_selection", message: "One selected book was not found." },
    { at: "2", type: "grounding_gap", message: "One week needs review." },
    { at: "3", type: "done", message: "Complete." },
  ]} />);
  expect(screen.getByText("One selected book was not found.")).toBeTruthy();
  expect(screen.getByText("One week needs review.")).toBeTruthy();
});
