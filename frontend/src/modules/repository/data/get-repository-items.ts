"server-only";

import { getInstructorInitials } from "@/shared/lib/utils";
import { getRepositories } from "./get-repositories";
import type { RepositoryItem } from "../types";

export async function getRepositoryItems(): Promise<{
  items: RepositoryItem[];
  academicYears: string[];
  programs: string[];
  instructors: string[];
}> {
  const res = await getRepositories();

  const items: RepositoryItem[] = res.map((item) => ({
    id: item.id,
    courseCode: item.courseCode,
    title: item.title,
    semester: item.semester,
    academicYear: item.academicYear,
    archived: item.archived,
    deprecated: item.deprecated,
    status: item.deprecated
      ? "Deprecated"
      : item.archived
        ? "Archived"
        : "Finalized",
    programs: item.programs,
    instructors: item.instructors.map((instructor) => ({
      ...instructor,
      instructorInitials: getInstructorInitials(instructor?.name) ?? "NA",
      instructorColor: "primary",
    })),
  }));

  const academicYears = [
    "All Years",
    ...Array.from(
      new Set(
        items
          .map((r) => r.semester.match(/\d{4}-\d{4}/)?.[0])
          .filter(Boolean) as string[],
      ),
    ),
  ];

  const programs = [
    "All Programs",
    ...Array.from(
      new Set(items.flatMap((r) => r.programs.map((p) => p.name))),
    ),
  ];

  const instructors = [
    "All Instructors",
    ...Array.from(
      new Set(items.flatMap((r) => r.instructors.map((i) => i.name))),
    ),
  ];

  return { items, academicYears, programs, instructors };
}
