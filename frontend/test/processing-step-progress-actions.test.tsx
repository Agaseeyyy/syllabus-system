import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ProcessingStepProgress, type ProcessingStep } from "@/shared/components/feedback/processing-step-progress";

afterEach(cleanup);

const steps: ProcessingStep[] = [
  {
    label: "Aligning course and program outcomes",
    status: "done",
    notes: ["Generating course and program outcomes"],
  },
  {
    label: "Building the weekly learning plan",
    status: "active",
    notes: ["Drafting weekly topics and schedule", "Reviewing library evidence"],
  },
  { label: "Building the course outline", status: "pending" },
];

it("expands the active step and lets completed steps reveal their narration", () => {
  render(<ProcessingStepProgress steps={steps} activeStep={1} variant="actions" title="Generating syllabus update" showElapsed={false} />);

  expect(screen.getByText("1/3 steps")).toBeTruthy();
  expect(screen.getByText("In progress")).toBeTruthy();

  const activeRow = screen.getByRole("button", { name: /Building the weekly learning plan/ });
  expect(activeRow.closest("li")?.getAttribute("aria-current")).toBe("step");
  expect(activeRow.getAttribute("aria-expanded")).toBe("true");
  const activePanel = document.getElementById(activeRow.getAttribute("aria-controls") ?? "");
  expect(activePanel?.hidden).toBe(false);
  expect(activePanel?.textContent).toContain("Reviewing library evidence");

  const completedRow = screen.getByRole("button", { name: /Aligning course and program outcomes/ });
  expect(completedRow.getAttribute("aria-expanded")).toBe("false");
  const completedPanel = document.getElementById(completedRow.getAttribute("aria-controls") ?? "");
  expect(completedPanel?.hidden).toBe(true);
  fireEvent.click(completedRow);
  expect(completedRow.getAttribute("aria-expanded")).toBe("true");
  expect(completedPanel?.hidden).toBe(false);
  expect(completedPanel?.textContent).toContain("Generating course and program outcomes");

  // A pending step without narration has no disclosure control.
  expect(screen.queryByRole("button", { name: /Building the course outline/ })).toBeNull();
});

it("auto-expands a step when it becomes active", () => {
  const { rerender } = render(
    <ProcessingStepProgress steps={steps} activeStep={1} variant="actions" title="Generating syllabus update" showElapsed={false} />,
  );
  rerender(
    <ProcessingStepProgress
      steps={[
        { ...steps[0], status: "done" },
        { ...steps[1], status: "done" },
        {
          label: "Building the course outline",
          status: "active",
          notes: ["Projecting the course outline"],
        },
      ]}
      activeStep={2}
      variant="actions"
      title="Generating syllabus update"
      showElapsed={false}
    />,
  );

  const outlineRow = screen.getByRole("button", { name: /Building the course outline/ });
  expect(outlineRow.getAttribute("aria-expanded")).toBe("true");
  expect(document.getElementById(outlineRow.getAttribute("aria-controls") ?? "")?.textContent)
    .toContain("Projecting the course outline");

  const planRow = screen.getByRole("button", { name: /Building the weekly learning plan/ });
  expect(planRow.getAttribute("aria-expanded")).toBe("false");
});

it("shows a waiting state before the first progress payload", () => {
  render(<ProcessingStepProgress steps={[]} activeStep={0} variant="actions" title="Thinking" showElapsed={false} />);

  expect(screen.getByText("Queued")).toBeTruthy();
  expect(screen.queryByText(/0\/0 steps/)).toBeNull();
});
