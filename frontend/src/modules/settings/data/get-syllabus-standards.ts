import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type {
  ChoiceCatalog,
  CourseOption,
  CourseOutcomeCatalog,
  ProgramStandards,
} from "../types/standards";

type TemplateChoiceField = {
  name: string;
  label?: string;
  locked?: boolean;
  binding?: string;
  choiceCatalogKey?: string;
  valueSource?: string;
};

export type StandardsSettingsData = {
  programs: { id: string; name: string; code?: string; standards: ProgramStandards }[];
  catalogs: ChoiceCatalog[];
  courseOutcomeCatalogs: CourseOutcomeCatalog[];
  coursesByProgram: Record<string, CourseOption[]>;
  courseOutcomeError?: string;
  templates: {
    id: string;
    name: string;
    status: string;
    structure?: { variables?: TemplateChoiceField[] } | null;
  }[];
};

async function fetchStandards(cookie: string): Promise<ApiResult<StandardsSettingsData>> {
  "use cache";
  cacheTag("syllabus-standards", "settings", "templates");
  try {
    const [programResponse, catalogResponse, courseOutcomeResponse, templateResponse] = await Promise.all([
      fetch(`${API_BASE_URL}/v1/settings/programs`, { headers: { cookie } }),
      fetch(`${API_BASE_URL}/v1/settings/choice-catalogs`, { headers: { cookie } }),
      fetch(`${API_BASE_URL}/v1/settings/course-outcomes`, { headers: { cookie } }),
      fetch(`${API_BASE_URL}/v1/templates`, { headers: { cookie } }),
    ]);
    if (!programResponse.ok || !catalogResponse.ok) {
      return { ok: false, error: "Could not load syllabus standards. Refresh the page to retry." };
    }
    const programs = (await programResponse.json()) as {
      id: string;
      name: string;
      code?: string;
    }[];
    const records = await Promise.all(
      programs.map(async (program) => {
        const response = await fetch(
          `${API_BASE_URL}/v1/settings/programs/${encodeURIComponent(program.id)}/syllabus`,
          { headers: { cookie } },
        );
        if (response.status === 403) return null;
        if (!response.ok) throw new Error(`Could not load standards for ${program.name}.`);
        return { ...program, standards: (await response.json()) as ProgramStandards };
      }),
    );
    const catalogs = (await catalogResponse.json()) as ChoiceCatalog[];
    const courseOutcomes = courseOutcomeResponse.ok
      ? ((await courseOutcomeResponse.json()) as {
          catalogs: CourseOutcomeCatalog[];
          coursesByProgram: Record<string, CourseOption[]>;
        })
      : { catalogs: [], coursesByProgram: {} };
    const templateRecords = templateResponse.ok ? await templateResponse.json() : [];
    const templates = Array.isArray(templateRecords)
      ? templateRecords
      : (templateRecords.resources ?? []);
    return {
      ok: true,
      data: {
        programs: records.filter((record) => record !== null),
        catalogs,
        courseOutcomeCatalogs: courseOutcomes.catalogs,
        coursesByProgram: courseOutcomes.coursesByProgram,
        ...(!courseOutcomeResponse.ok
          ? { courseOutcomeError: "Course outcome lists are unavailable. Refresh the page to retry." }
          : {}),
        templates,
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not load syllabus standards.",
    };
  }
}

export const getSyllabusStandards = cache(async () => {
  await requireUser(["ADMIN", "STAFF", "PC"]);
  return fetchStandards((await headers()).get("cookie") ?? "");
});
