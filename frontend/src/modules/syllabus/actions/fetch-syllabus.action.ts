"use server";

import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";
import { normalizeDraftContents } from "@/modules/syllabus/utils/syllabus-contents";

import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

export async function fetchSyllabi({
  id,
}: {
  id: string;
}): Promise<SyllabusDraft> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}`, {
      headers: await headers(),
    });
    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }

    const json = await res.json();
    const structure = json.template?.structure ?? {};

    return {
      id: json.id,
      status: json.status,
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
      },
      creator: json.creator ?? null,
      instructors: json.instructors ?? [],
    };
  } catch (error) {
    console.error(error);
    return {
      id,
      status: "DRAFT",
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
}
