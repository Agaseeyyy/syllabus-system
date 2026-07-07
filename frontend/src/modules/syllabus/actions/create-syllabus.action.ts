"use server";

import { headers } from "next/headers";

export type CreateSyllabusActionState =
  | null
  | {
      success: false;
      errors: unknown;
      formData: {
        templateId: FormDataEntryValue | null;
        academicYear: FormDataEntryValue | null;
        semester: FormDataEntryValue | null;
        courseId: FormDataEntryValue | null;
        yearLevel: FormDataEntryValue | null;
        selectedProgramOutcomes: FormDataEntryValue | null;
      };
    }
  | {
      success: true;
      contents: unknown;
    };

/** First argument is previous state from `useActionState`; second is the submitted `FormData`. */
export async function createSyllabusAction(
  prevState: unknown,
  formData: FormData,
) {
  const raw = {
    templateId: formData.get("templateId"),
    academicYear: formData.get("academicYear"),
    semester: formData.get("semester"),
    courseId: formData.get("courseId"),
    yearLevel: formData.get("yearLevel"),
    selectedProgramOutcomes: formData.get("selectedProgramOutcomes"),
  };
  const selectedProgramOutcomes = parseSelectedProgramOutcomes(
    raw.selectedProgramOutcomes,
  );

  const body = {
    academicYear: raw.academicYear,
    semester: raw.semester,
    yearLevel: Number(raw.yearLevel),
    templateId: raw.templateId,
    courseId: raw.courseId,
    selectedProgramOutcomes,
  };

  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/syllabus`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: (await headers()).get("cookie") ?? "",
        },
        body: JSON.stringify(body),
      },
    );

    if (!res.ok) {
      const errorData = await res.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message ||
          errorData.error || { api: [errorData] },
        formData: raw,
      };
    }

    const data = await res.json();

    return {
      success: true,
      syllabusId: data.resources.id,
    };
  } catch (error) {
    console.error("Error creating syllabus:", error);
    return {
      success: false,
      errors: { network: [String(error)] },
      formData: raw,
    };
  }
}

function parseSelectedProgramOutcomes(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value.trim()) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
