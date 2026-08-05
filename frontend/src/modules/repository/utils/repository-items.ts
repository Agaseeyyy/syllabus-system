import { getInstructorInitials } from "@/shared/utils/utils";

import type { RepositoryItem } from "@/modules/repository/types/repository";
import type { Repository } from "@/modules/repository/types/repository";

export function toRepositoryItem(repo: Repository): RepositoryItem {
  return {
    id: repo.id,
    createdAt: repo.createdAt,
    courseCode: repo.courseCode,
    title: repo.title,
    semester: repo.semester,
    academicYear: repo.academicYear,
    archived: repo.archived,
    status: repo.archived ? "Archived" : "Checked",
    programs: repo.programs,
    instructors: repo.instructors.map((instructor) => ({
      ...instructor,
      instructorInitials: getInstructorInitials(instructor?.name) ?? "NA",
      instructorColor: "primary",
    })),
  };
}

export function buildAcademicYears(items: RepositoryItem[]): string[] {
  return [
    "All Years",
    ...Array.from(
      new Set(items.map((r) => r.academicYear).filter(Boolean) as string[]),
    ),
  ];
}

export function buildPrograms(items: RepositoryItem[]): string[] {
  return [
    "All Programs",
    ...Array.from(new Set(items.flatMap((r) => r.programs.map((p) => p.name)))),
  ];
}

export function buildInstructors(items: RepositoryItem[]): string[] {
  return [
    "All Instructors",
    ...Array.from(new Set(items.flatMap((r) => r.instructors.map((i) => i.name)))),
  ];
}