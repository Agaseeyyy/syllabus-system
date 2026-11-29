import { describe, expect, it } from "vitest";

import {
  buildElectiveInfoByCourseId,
  getElectiveAssignBlockedReason,
} from "@/modules/courses/utils/elective";

const courses = [
  {
    id: "elect-2b",
    courseCode: "ELECT 2B",
    title: "Elective 2",
    siasCourseCode: null,
  },
  {
    id: "elect-1b",
    courseCode: "ELECT 1B",
    title: "Elective 1",
  },
  {
    id: "itec-321",
    courseCode: "ITEC 321",
    title: "Web System and Technologies 3",
  },
  {
    id: "itec-312",
    courseCode: "ITEC 312",
    title: "Computer Programming 1",
  },
];

const mappings = [
  {
    siasCode: "ELECT 2B",
    courseId: "itec-321",
    courseCode: "ITEC 321",
    title: "Web System and Technologies 3",
  },
];

describe("buildElectiveInfoByCourseId", () => {
  it("marks a generic slot with the course it is mapped to", () => {
    const info = buildElectiveInfoByCourseId({ courses, mappings });

    expect(info.get("elect-2b")).toEqual({
      slotCode: "ELECT 2B",
      mappedCourseId: "itec-321",
      mappedCourseCode: "ITEC 321",
      mappedCourseTitle: "Web System and Technologies 3",
    });
  });

  it("marks an unmapped generic course as a slot with no target", () => {
    const info = buildElectiveInfoByCourseId({ courses, mappings });

    expect(info.get("elect-1b")).toEqual({ slotCode: "ELECT 1B" });
  });

  it("marks the mapped course as the slot's target", () => {
    const info = buildElectiveInfoByCourseId({ courses, mappings });

    expect(info.get("itec-321")).toEqual({
      slotCode: "ELECT 2B",
      isMappedTarget: true,
    });
  });

  it("leaves ordinary courses out of the map", () => {
    const info = buildElectiveInfoByCourseId({ courses, mappings });

    expect(info.has("itec-312")).toBe(false);
  });

  it("matches a slot through siasCourseCode, ignoring punctuation and case", () => {
    const info = buildElectiveInfoByCourseId({
      courses: [
        {
          id: "elect-alias",
          courseCode: "ELECT-2B",
          title: "Elective 2",
          siasCourseCode: "elect 2b",
        },
      ],
      mappings,
    });

    expect(info.get("elect-alias")).toMatchObject({
      slotCode: "ELECT 2B",
      mappedCourseCode: "ITEC 321",
    });
  });
});

describe("getElectiveAssignBlockedReason", () => {
  it("points a mapped slot at the course that owns the placement", () => {
    expect(
      getElectiveAssignBlockedReason({
        slotCode: "ELECT 2B",
        mappedCourseCode: "ITEC 321",
      }),
    ).toBe(
      "This elective slot is mapped to ITEC 321. Assign instructors on ITEC 321.",
    );
  });

  it("asks for a mapping on an unmapped slot", () => {
    expect(getElectiveAssignBlockedReason({ slotCode: "ELECT 1B" })).toBe(
      "Map this elective slot to a course before assigning instructors.",
    );
  });

  it("leaves ordinary and mapped-target courses to the regular message", () => {
    expect(getElectiveAssignBlockedReason(undefined)).toBeNull();
    expect(
      getElectiveAssignBlockedReason({
        slotCode: "ELECT 2B",
        isMappedTarget: true,
      }),
    ).toBeNull();
  });
});
