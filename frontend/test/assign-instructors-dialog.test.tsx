import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

const assignInstructors = vi.fn();
const routerRefresh = vi.fn();

vi.mock("@/modules/courses/actions/assign-instructors.action", () => ({
  assignInstructors: (...args: unknown[]) => assignInstructors(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}));

import {
  AssignInstructorsDialog,
  type AssignableCourse,
} from "@/modules/courses/components/assign-instructors-dialog";
import type { InstructorOption } from "@/modules/courses/types/curriculum";

afterEach(cleanup);

const ada: InstructorOption = {
  id: "i1",
  name: "Ada Lovelace",
  email: "ada@x.com",
  role: "instructor",
};
const bob: InstructorOption = {
  id: "i2",
  name: "Bob Marley",
  email: "bob@x.com",
  role: "instructor",
};

function makeCourse(overrides?: Partial<AssignableCourse>): AssignableCourse {
  return {
    id: "co1",
    courseCode: "CS1",
    title: "Intro to CS",
    units: 3,
    curriculum: [
      {
        curriculumId: "cA",
        yearLevel: [1],
        semester: "1st",
        curriculum: { name: "BSIT" },
        instructors: [{ id: "i1", name: "Ada Lovelace", email: "ada@x.com" }],
      },
      {
        curriculumId: "cB",
        yearLevel: [2],
        semester: "2nd",
        curriculum: { name: "BSIT" },
        instructors: [],
      },
    ],
    ...overrides,
  };
}

const instructors = [ada, bob];

function checkedState(name: RegExp): boolean {
  const box = screen.getByRole("checkbox", { name });
  return box.getAttribute("aria-checked") === "true";
}

function selectedCount(): string {
  return screen.getByText(/Faculty \/ Instructors \(\d+ selected\)/).textContent ?? "";
}

describe("AssignInstructorsDialog", () => {
  beforeEach(() => {
    assignInstructors.mockReset();
    routerRefresh.mockReset();
  });

  it("prefills checkboxes from the placement's assigned instructors on open", () => {
    render(
      <AssignInstructorsDialog
        open
        onOpenChange={() => {}}
        course={makeCourse()}
        instructors={instructors}
      />,
    );
    expect(checkedState(/Ada/)).toBe(true);
    expect(checkedState(/Bob/)).toBe(false);
    expect(selectedCount()).toContain("(1 selected)");
  });

  it("updates the selection count when an instructor is toggled", () => {
    render(
      <AssignInstructorsDialog
        open
        onOpenChange={() => {}}
        course={makeCourse()}
        instructors={instructors}
      />,
    );
    const box = screen.getByRole("checkbox", { name: /Bob/ });
    fireEvent.click(box);
    expect(box.getAttribute("aria-checked")).toBe("true");
    expect(selectedCount()).toContain("(2 selected)");
  });

  it("resets the selection when the dialog is closed and reopened", () => {
    const course = makeCourse();
    const { rerender } = render(
      <AssignInstructorsDialog
        open
        onOpenChange={() => {}}
        course={course}
        instructors={instructors}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Bob/ }));
    expect(selectedCount()).toContain("(2 selected)");

    rerender(
      <AssignInstructorsDialog
        open={false}
        onOpenChange={() => {}}
        course={course}
        instructors={instructors}
      />,
    );
    rerender(
      <AssignInstructorsDialog
        open
        onOpenChange={() => {}}
        course={course}
        instructors={instructors}
      />,
    );
    expect(checkedState(/Bob/)).toBe(false);
    expect(selectedCount()).toContain("(1 selected)");
  });

  it("re-syncs the selection when the course prop is replaced with new assignments", () => {
    const courseA = makeCourse();
    const courseB = makeCourse();
    courseB.curriculum = courseB.curriculum.map((entry) =>
      entry.curriculumId === "cA"
        ? { ...entry, instructors: [{ id: "i1", name: "Ada Lovelace", email: "ada@x.com" }, { id: "i2", name: "Bob Marley", email: "bob@x.com" }] }
        : entry,
    );

    const { rerender } = render(
      <AssignInstructorsDialog
        open
        onOpenChange={() => {}}
        course={courseA}
        instructors={instructors}
      />,
    );
    expect(checkedState(/Bob/)).toBe(false);

    rerender(
      <AssignInstructorsDialog
        open
        onOpenChange={() => {}}
        course={courseB}
        instructors={instructors}
      />,
    );
    expect(checkedState(/Bob/)).toBe(true);
    expect(selectedCount()).toContain("(2 selected)");
  });

  it("honors defaultCurriculumId for the initial placement", () => {
    render(
      <AssignInstructorsDialog
        open
        onOpenChange={() => {}}
        course={makeCourse()}
        instructors={instructors}
        defaultCurriculumId="cB"
      />,
    );
    expect(checkedState(/Ada/)).toBe(false);
    expect(selectedCount()).toContain("(0 selected)");
  });
});
