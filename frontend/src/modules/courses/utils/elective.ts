/** Matches the planner and backend mapping key: case and punctuation agnostic. */
export function normalizeElectiveCode(value: string | null | undefined) {
  return String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** SIAS sends "Elective 1" for a slot; a real course has its own title. */
export function isGenericElectiveCourse(course: { title: string }) {
  return /^(is\s+)?elective\b/i.test(course.title.trim());
}

/** What the catalog needs to explain a course's part in the elective plan. */
export type ElectiveCourseInfo = {
  /** The SIAS slot, for example "ELECT 2B". */
  slotCode: string;
  mappedCourseId?: string;
  mappedCourseCode?: string;
  mappedCourseTitle?: string;
  /** True when this is the real course a slot is mapped to. */
  isMappedTarget?: boolean;
};

type ElectiveCourseLike = {
  id: string;
  courseCode: string;
  title: string;
  siasCourseCode?: string | null;
};

type ElectiveMappingLike = {
  siasCode: string;
  courseId: string;
  courseCode: string;
  title: string;
};

/**
 * Describes the elective slots and mapped targets among the courses on screen.
 *
 * A generic slot often has no placement once its mapping is promoted, so the
 * mapping, not `programCourses`, is what identifies it. The target is keyed by
 * the mapping's course id so the real course also says which slot it fills.
 */
export function buildElectiveInfoByCourseId({
  courses,
  mappings,
}: {
  courses: readonly ElectiveCourseLike[];
  mappings: readonly ElectiveMappingLike[];
}): Map<string, ElectiveCourseInfo> {
  const infoByCourseId = new Map<string, ElectiveCourseInfo>();
  const mappingBySlot = new Map<string, ElectiveMappingLike>();

  for (const mapping of mappings) {
    const key = normalizeElectiveCode(mapping.siasCode);
    if (key && !mappingBySlot.has(key)) mappingBySlot.set(key, mapping);
  }

  for (const course of courses) {
    if (!isGenericElectiveCourse(course)) continue;

    const key = normalizeElectiveCode(
      course.siasCourseCode ?? course.courseCode,
    );
    const mapping = key ? mappingBySlot.get(key) : undefined;

    infoByCourseId.set(course.id, {
      slotCode:
        mapping?.siasCode ?? course.siasCourseCode ?? course.courseCode,
      ...(mapping
        ? {
            mappedCourseId: mapping.courseId,
            mappedCourseCode: mapping.courseCode,
            mappedCourseTitle: mapping.title,
          }
        : {}),
    });
  }

  for (const mapping of mappings) {
    if (infoByCourseId.has(mapping.courseId)) continue;
    if (!courses.some((course) => course.id === mapping.courseId)) continue;

    infoByCourseId.set(mapping.courseId, {
      slotCode: mapping.siasCode,
      isMappedTarget: true,
    });
  }

  return infoByCourseId;
}

/**
 * Why Assign is disabled for this course, when the reason is elective-specific.
 * A null answer leaves the regular placement message in place.
 */
export function getElectiveAssignBlockedReason(
  info: ElectiveCourseInfo | null | undefined,
): string | null {
  if (!info || info.isMappedTarget) return null;

  if (info.mappedCourseCode) {
    return `This elective slot is mapped to ${info.mappedCourseCode}. Assign instructors on ${info.mappedCourseCode}.`;
  }

  return "Map this elective slot to a course before assigning instructors.";
}
