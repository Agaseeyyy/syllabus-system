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
    status: repo.archived ? "In Repository" : "Checked",
    programs: repo.programs,
    instructors: repo.instructors.map((instructor) => ({
      ...instructor,
      instructorInitials: getInstructorInitials(instructor?.name) ?? "NA",
      instructorColor: "primary",
    })),
  };
}
