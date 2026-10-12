import "server-only";

import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { normalizeDraftContents } from "@/modules/syllabus/utils/syllabus-contents";

import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

// `Response.json()` resolves to the raw parsed body; alias it so the cached
// result stays serializable without spelling an `any` keyword.
type SyllabusJson = Awaited<ReturnType<Response["json"]>>;

/**
 * Raw, serializable fetch outcome. `"use cache"` stores the entry even when the
 * scope throws, so the cached loader must never throw or build a draft: it only
 * reports status/json, and the uncached wrapper decides the 403/404 throw versus
 * fallback. Caching those decisions would pin a stub draft after a transient
 * backend outage.
 */
type SyllabusFetch =
  | { ok: true; status: 200; json: SyllabusJson }
  | { ok: false; status: number };

async function loadSyllabusData(
  id: string,
  cookie: string,
): Promise<SyllabusFetch> {
  "use cache";
  cacheTag("syllabus", "syllabus-standards");

  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}`, {
      headers: { cookie },
    });

    if (!res.ok) {
      return { ok: false, status: res.status };
    }

    return { ok: true, status: 200, json: await res.json() };
  } catch (error) {
    console.error(error);
    // Network or malformed-JSON failure; status 0 maps to the fallback below.
    return { ok: false, status: 0 };
  }
}

export async function getSyllabus({ id }: { id: string }): Promise<SyllabusDraft> {
  const cookie = (await headers()).get("cookie") ?? "";
  const result = await loadSyllabusData(id, cookie);

  if (!result.ok) {
    if (result.status === 403 || result.status === 404) {
      throw new Error("Syllabus not found or you don't have access to it.");
    }
    console.error(`getSyllabus: ${result.status}`);
    return createFallbackDraft(id);
  }

  const json = result.json;
  const structure = json.template?.structure ?? {};

  return {
    id: json.id,
    courseId: json.courseId,
    curriculumId: json.curriculumId,
    status: json.status,
    updatedAt: json.updatedAt ? String(json.updatedAt) : null,
    checkedAt: json.checkedAt ? String(json.checkedAt) : null,
    isPublic: Boolean(json.isPublic),
    publicShareToken: json.publicShareToken ?? null,
    academicYear: json.academicYear,
    semester: json.semester,
    yearLevel: json.yearLevel,
    course: { ...json.courses, programs: json.programs ?? [] },
    selectedProgramOutcomes: json.selectedProgramOutcomes ?? [],
    selectedProgramOutcomeIds: json.selectedProgramOutcomeIds ?? [],
    choiceSelections: json.choiceSelections ?? {},
    standardsRevision: json.standardsRevision ?? null,
    standardsSnapshot: json.standardsSnapshot ?? null,
    standardsReadiness: json.standardsReadiness ?? [],
    standardsContext: json.standardsContext ?? null,
    contents: normalizeDraftContents({
      contents: json.contents ?? {},
      structure,
      course: json.courses,
      academicYear: json.academicYear,
      semester: json.semester,
      yearLevel: json.yearLevel,
    }),
    template: {
      id: json.template?.id ?? "",
      structure,
      lockedFields: json.template?.lockedFields ?? {},
    },
    creator: json.creator ?? null,
    instructors: json.instructors ?? [],
  };
}

function createFallbackDraft(id: string): SyllabusDraft {
  return {
    id,
    status: "DRAFT",
    // No trusted concurrency baseline: the editor blocks content writes until
    // canonical data can be fetched (see draft layout `canPersist`).
    updatedAt: null,
    checkedAt: null,
    isPublic: false,
    publicShareToken: null,
    academicYear: "",
    semester: "",
    yearLevel: 0,
    contents: {},
    course: { courseCode: "—", title: "Syllabus" },
    selectedProgramOutcomes: [],
    template: {
      id: "",
      structure: { variables: [], loops: [] },
    },
    creator: null,
    instructors: [],
  };
}
