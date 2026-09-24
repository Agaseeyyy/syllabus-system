import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { InstructorSyllabus } from "@/modules/syllabus/types/instructor-syllabus";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";

export type GetSyllabusListResult = ApiResult<InstructorSyllabus[]>;

/**
 * Lists the instructor's syllabi for the syllabi list page.
 *
 * @param includeArchived Also return rows that are closed terms or repository
 *   copies. The course page needs them to show work that is already finished.
 */
export const getSyllabusList = cache(
  async (includeArchived = false): Promise<GetSyllabusListResult> => {
    // Redirects when there is no session.
    await requireUser();

    return fetchResult<InstructorSyllabus[]>(
      `${API_BASE_URL}/v1/syllabus${includeArchived ? "?includeArchived=true" : ""}`,
      "syllabus list",
    );
  },
);
