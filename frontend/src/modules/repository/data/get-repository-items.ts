import "server-only";

import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";
import { getInstructorInitials } from "@/shared/lib/utils";

import type { RepositoryItem } from "../types";
import { getRepositories } from "./get-repositories";

export type GetRepositoryItemsResult =
  | {
      ok: true;
      data: {
        items: RepositoryItem[];
        academicYears: string[];
        programs: string[];
        instructors: string[];
      };
    }
  | { ok: false; error: string };

/**
 * Aggregates the raw repositories list into the shape consumed by the
 * repository browser (items plus filter facet lists).
 */
export const getRepositoryItems = cache(
  async (): Promise<GetRepositoryItemsResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    const res = await getRepositories();
    if (!res.ok) return res;

    const repos = res.data;

    const items: RepositoryItem[] = repos.map((item) => ({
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

    return {
      ok: true,
      data: { items, academicYears, programs, instructors },
    };
  },
);
