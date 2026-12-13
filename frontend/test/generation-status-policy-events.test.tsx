// @vitest-environment node
import "./jsdom-env";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { GenerationStatus } from "@/modules/syllabus/components/ai-copilot/generation-status";
import type { GenerationEvent } from "@/modules/syllabus/types/ai";

afterEach(cleanup);

const at = "2026-12-11T00:00:00.000Z";
const doneEvent: GenerationEvent = { at, type: "done", message: "Done" };

it("renders a policy_clauses_incomplete event with a readable label", () => {
  render(
    <GenerationStatus
      events={[
        doneEvent,
        { at, type: "policy_clauses_incomplete", message: "Institutional clause incomplete: course outcome (course_outcomes.course_outcome) missing canonical ai clause \"responsible use of artificial intelligence in this field\". The draft is unchanged." },
      ]}
      finalSectionCount={3}
    />,
  );
  expect(screen.getByText("Mandated-clause check:")).toBeTruthy();
  expect(screen.getByText(/Institutional clause incomplete:/)).toBeTruthy();
  expect(screen.getByText(/The draft is unchanged/)).toBeTruthy();
});

it("renders the first-pass success event as a plain status, not a problem", () => {
  render(
    <GenerationStatus
      events={[
        doneEvent,
        { at, type: "policy_clauses_present", message: "Mandated course-outcome and course-indicator clauses are present." },
      ]}
      finalSectionCount={3}
    />,
  );
  expect(screen.getByText("Mandated course-outcome and course-indicator clauses are present.")).toBeTruthy();
  expect(screen.queryByText("Mandated-clause check:")).toBeNull();
  expect(screen.queryByText("Course-requirements clause check:")).toBeNull();
});

it("renders a mandated-clause-unmarked event as an informational status line, not a warning", () => {
  render(
    <GenerationStatus
      events={[
        doneEvent,
        { at, type: "policy_clause_unmarked", message: "Mandated clause vocabulary present but unmarked for gad in course_outcomes.course_outcome row 1; keeping the draft as generated." },
      ]}
      finalSectionCount={3}
    />,
  );
  expect(screen.getByText(/present but unmarked for gad/)).toBeTruthy();
  expect(screen.queryByText("Mandated-clause check:")).toBeNull();
  expect(screen.queryByText("Course-requirements clause check:")).toBeNull();
});

it("an unknown event type does not break the panel", () => {
  const unknown = { at, type: "brand_new_backend_event", message: "Something new happened." } as unknown as GenerationEvent;
  const { container } = render(<GenerationStatus events={[unknown]} />);
  expect(container.textContent).toBe("");
  cleanup();
  render(<GenerationStatus events={[unknown, doneEvent]} finalSectionCount={1} />);
  expect(screen.getByText(/1 section generated/)).toBeTruthy();
});
