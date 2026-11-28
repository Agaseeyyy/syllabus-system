import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { CourseCard } from "@/modules/courses/components/course-card";
import { CourseTable } from "@/modules/courses/components/course-table";
import type { AdminCourse } from "@/modules/courses/types/program-plan";
import {
  buildElectiveInfoByCourseId,
  type ElectiveCourseInfo,
} from "@/modules/courses/utils/elective";
import { TooltipProvider } from "@/shared/components/ui/tooltip";

afterEach(cleanup);

const placement = {
  id: "pc-itec-321",
  programId: "BSIT",
  yearLevel: [3],
  semester: "1st Semester",
  program: { id: "BSIT", name: "BSIT" },
};

function makeCourse(
  overrides: Pick<AdminCourse, "id" | "courseCode" | "title"> &
    Partial<AdminCourse>,
): AdminCourse {
  return {
    units: 3,
    classes: [{ type: "LECTURE", hours: 3 }],
    programCourses: [],
    ...overrides,
  };
}

const mappedSlot = makeCourse({
  id: "elect-2b",
  courseCode: "ELECT 2B",
  title: "Elective 2",
});
const unmappedSlot = makeCourse({
  id: "elect-1b",
  courseCode: "ELECT 1B",
  title: "Elective 1",
});
const mappedTarget = makeCourse({
  id: "itec-321",
  courseCode: "ITEC 321",
  title: "Web System and Technologies 3",
  programCourses: [placement],
});
const ordinaryCourse = makeCourse({
  id: "itec-312",
  courseCode: "ITEC 312",
  title: "Computer Programming 1",
});

const mappings = [
  {
    siasCode: "ELECT 2B",
    courseId: "itec-321",
    courseCode: "ITEC 321",
    title: "Web System and Technologies 3",
  },
];

const electiveInfoByCourseId = buildElectiveInfoByCourseId({
  courses: [mappedSlot, unmappedSlot, mappedTarget, ordinaryCourse],
  mappings,
});

const mappedReason =
  "This elective slot is mapped to ITEC 321. Assign instructors on ITEC 321.";
const unmappedReason =
  "Map this elective slot to a course before assigning instructors.";
const regularReason =
  "Add course to a program first to assign instructors";

function renderCard(course: AdminCourse, info?: ElectiveCourseInfo) {
  return render(
    <TooltipProvider>
      <CourseCard
        course={course}
        onEdit={vi.fn()}
        onAssign={vi.fn()}
        electiveInfo={info}
      />
    </TooltipProvider>,
  );
}

describe("CourseCard elective identifiers", () => {
  it("shows a mapped slot as an elective and points Assign at its target", () => {
    renderCard(mappedSlot, electiveInfoByCourseId.get(mappedSlot.id));

    expect(screen.getByText("ELECT 2B")).toBeTruthy();
    expect(screen.getByText("Elective")).toBeTruthy();
    expect(screen.getByText(/Mapped to/).textContent).toBe("Mapped to ITEC 321");
    expect(screen.queryByText("Not placed")).toBeNull();
    expect(
      screen.getByRole("button", { name: mappedReason }),
    ).toHaveProperty("disabled", true);
  });

  it("shows an unmapped generic slot without a placement", () => {
    renderCard(unmappedSlot, electiveInfoByCourseId.get(unmappedSlot.id));

    expect(screen.getByText("Elective")).toBeTruthy();
    expect(screen.getByText("Elective slot · not mapped")).toBeTruthy();
    expect(screen.queryByText("Not placed")).toBeNull();
    expect(
      screen.getByRole("button", { name: unmappedReason }),
    ).toHaveProperty("disabled", true);
  });

  it("marks the mapped target with the slot it fills", () => {
    renderCard(mappedTarget, electiveInfoByCourseId.get(mappedTarget.id));

    expect(screen.getByText("ITEC 321")).toBeTruthy();
    expect(screen.getByText("Elective")).toBeTruthy();
    expect(screen.getByText(/Elective slot/).textContent).toBe(
      "Elective slot ELECT 2B",
    );
    expect(
      screen.getByRole("button", { name: "Assign" }),
    ).toHaveProperty("disabled", false);
  });

  it("leaves an ordinary unplaced course on the regular message", () => {
    renderCard(ordinaryCourse, electiveInfoByCourseId.get(ordinaryCourse.id));

    expect(screen.queryByText("Elective")).toBeNull();
    expect(screen.getByText("Not placed")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: regularReason }),
    ).toHaveProperty("disabled", true);
  });
});

describe("CourseTable elective identifiers", () => {
  it("shows the same slot and target identifiers in list view", () => {
    render(
      <TooltipProvider>
        <CourseTable
          courses={[mappedSlot, unmappedSlot, mappedTarget, ordinaryCourse]}
          total={4}
          page={1}
          pageSize={9}
          onSort={vi.fn()}
          pushHref={vi.fn()}
          onEdit={vi.fn()}
          onAssign={vi.fn()}
          electiveInfoByCourseId={electiveInfoByCourseId}
        />
      </TooltipProvider>,
    );

    expect(screen.getByText(/Mapped to/).textContent).toBe("Mapped to ITEC 321");
    const slotLabels = screen
      .getAllByText(/Elective slot/)
      .map((element) => element.textContent);
    expect(slotLabels).toContain("Elective slot · not mapped");
    expect(slotLabels).toContain("Elective slot ELECT 2B");
    expect(screen.getByText("Not placed")).toBeTruthy();
    expect(screen.getAllByText("Elective")).toHaveLength(3);
    expect(
      screen.getByRole("button", { name: mappedReason }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("button", { name: unmappedReason }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("button", { name: regularReason }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("button", { name: "Assign Instructors" }),
    ).toHaveProperty("disabled", false);
  });
});
