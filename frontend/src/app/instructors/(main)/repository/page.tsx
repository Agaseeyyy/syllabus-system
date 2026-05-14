import type { Metadata } from "next";
import { getInstructorInitials } from "@/lib/utils";
import { AppPageShell } from "@/components/app-page-shell";
import { ArchiveGrid } from "./components/RepositoryGrid";
import { Repository, RepositoryItem } from "./types";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "Repository",
  description: "View all past syllabi for reference",
};

export const dynamic = "force-dynamic";

export default async function RepositoryPage() {
  let repository: RepositoryItem[] = [];

  try {
    const headersList = await headers();
    const cookieHeader = headersList.get("cookie") || "";
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/repository`,
      {
        cache: "no-store",
        headers: {
          Cookie: cookieHeader,
        },
      },
    );

    if (!res.ok) throw new Error(`API error ${res.status}`);

    const json = await res.json();
    repository = json.map((item: Repository): RepositoryItem => {
      return {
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
      };
    });
  } catch (err) {
    console.error(err);
  }

  const academicYears = [
    "All Years",
    ...Array.from(
      new Set(
        repository
          .map((r) => r.semester.match(/\d{4}-\d{4}/)?.[0])
          .filter(Boolean) as string[],
      ),
    ),
  ];

  const programs = [
    "All Programs",
    ...Array.from(
      new Set(repository.flatMap((r) => r.programs.map((p) => p.name))),
    ),
  ];

  const instructors = [
    "All Instructors",
    ...Array.from(
      new Set(repository.flatMap((r) => r.instructors.map((i) => i.name))),
    ),
  ];

  return (
    <AppPageShell>
      <ArchiveGrid
        items={repository}
        academicYears={academicYears}
        programs={programs}
        instructors={instructors}
      />
    </AppPageShell>
  );
}
