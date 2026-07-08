import "server-only";

import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";

import type { RepositoryItem } from "@/modules/repository/types/repository";
import { getRepositories } from "./get-repositories";
import { toRepositoryItem, buildAcademicYears, buildPrograms, buildInstructors } from "@/modules/repository/lib/helpers/repository-items";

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

    const items: RepositoryItem[] = repos.map(toRepositoryItem);

    const academicYears = buildAcademicYears(items);
    const programs = buildPrograms(items);
    const instructors = buildInstructors(items);

    return {
      ok: true,
      data: { items, academicYears, programs, instructors },
    };
  },
);