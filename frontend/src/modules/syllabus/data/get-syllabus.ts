import "server-only";

import { authHeaders } from "@/shared/lib/auth-headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { normalizeDraftContents } from "@/modules/syllabus/utils/syllabus-contents";

import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

export async function getSyllabus({ id }: { id: string }): Promise<SyllabusDraft> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}`, {
      headers: await authHeaders(),
    });
  } catch (error) {
    console.error(error);
    return createFallbackDraft(id);
  }

  if (!res.ok) {
    if (res.status === 403 || res.status === 404) {
      throw new Error("Syllabus not found or you don't have access to it.");
    }
    console.error(`getSyllabus: ${res.status} ${res.statusText}`);
    return createFallbackDraft(id);
  }

  const json = await res.json();
  const structure = json.template?.structure ?? {};

  return {
    id: json.id,
    status: json.status,
    checkedAt: json.checkedAt ? String(json.checkedAt) : null,
    isPublic: Boolean(json.isPublic),
    publicShareToken: json.publicShareToken ?? null,
    academicYear: json.academicYear,
    semester: json.semester,
    yearLevel: json.yearLevel,
    course: { ...json.courses, programs: json.programs ?? [] },
    selectedProgramOutcomes: json.selectedProgramOutcomes ?? [],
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
