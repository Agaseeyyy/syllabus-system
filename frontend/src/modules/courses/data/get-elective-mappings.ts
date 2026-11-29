import "server-only";

import { cache } from "react";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";

export type ElectiveMapping = {
  /** The SIAS slot, for example "ELECT 1B". */
  siasCode: string;
  courseId: string;
  courseCode: string;
  title: string;
};

export type ElectiveMappingsData = {
  periodCode: string;
  academicYear: string;
  semester: string;
  mappings: ElectiveMapping[];
};

export type GetElectiveMappingsResult = ApiResult<ElectiveMappingsData>;

async function fetchElectiveMappings(
  cookie: string,
  programId: string,
): Promise<GetElectiveMappingsResult> {
  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/program-plans/${encodeURIComponent(programId)}/electives`,
      { headers: { cookie } },
    );

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch elective mappings: ${response.statusText}`,
      };
    }

    return { ok: true, data: (await response.json()) as ElectiveMappingsData };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getElectiveMappings = cache(
  async (programId: string): Promise<GetElectiveMappingsResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchElectiveMappings(cookie, programId);
  },
);
