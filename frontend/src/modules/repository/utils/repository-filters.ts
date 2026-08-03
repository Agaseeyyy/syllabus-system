import type { RepositoryItem } from "@/modules/repository/types/repository";

// ─── Filter + sort options ─────────────────────────────────────────────────────

type FilterOptions = {
  search?: string;
  academicYear?: string;
  program?: string;
  instructor?: string;
  sortBy?: "newest" | "oldest";
};

// ─── Filter and sort repository items ───────────────────────────────────────────

export function filterRepositoryItems(
  items: RepositoryItem[],
  options: FilterOptions,
): RepositoryItem[] {
  let result = [...items];

  if (options.search?.trim()) {
    const q = options.search.trim().toLowerCase();
    result = result.filter(
      (item) =>
        item.courseCode.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q),
    );
  }

  if (options.academicYear && options.academicYear !== "All Years") {
    result = result.filter((item) =>
      item.academicYear.includes(options.academicYear!),
    );
  }

  if (options.program && options.program !== "All Programs") {
    result = result.filter((item) =>
      item.programs.some((p) => p.name === options.program),
    );
  }

  if (options.instructor && options.instructor !== "All Instructors") {
    result = result.filter((item) =>
      item.instructors.some((i) => i.name === options.instructor),
    );
  }

  result = [...result].sort((a, b) =>
    options.sortBy === "oldest"
      ? a.id.localeCompare(b.id)
      : b.id.localeCompare(a.id),
  );

  return result;
}