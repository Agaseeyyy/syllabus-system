"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { ChoiceSelectionsSchema } from "@syllabus-system/shared";

import { parseSelectedProgramOutcomes } from "@/modules/syllabus/utils/parse-program-outcomes";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";

export type CreateSyllabusActionState =
  | null
  | {
      success: false;
      errors: unknown;
      formData: {
        templateId: FormDataEntryValue | null;
        courseId: FormDataEntryValue | null;
        selectedProgramOutcomes: FormDataEntryValue | null;
      };
    }
  | {
      success: false;
      duplicate: { message: string; existingSyllabusId: string };
      formData: {
        templateId: FormDataEntryValue | null;
        courseId: FormDataEntryValue | null;
        selectedProgramOutcomes: FormDataEntryValue | null;
      };
    }
  | {
      success: true;
      contents: unknown;
    };

/** First argument is previous state from `useActionState`; second is the submitted `FormData`. */
export async function createSyllabus(
  prevState: unknown,
  formData: FormData,
) {
  await requireUser();
  const raw = {
    templateId: formData.get("templateId"),
    courseId: formData.get("courseId"),
    curriculumId: formData.get("curriculumId"),
    selectedProgramOutcomes: formData.get("selectedProgramOutcomes"),
  };
  const selectedProgramOutcomes = parseSelectedProgramOutcomes(
    raw.selectedProgramOutcomes,
  );

  const body = {
    templateId: raw.templateId,
    courseId: raw.courseId,
    curriculumId: raw.curriculumId,
    selectedProgramOutcomes,
  };

  try {
    const selections = {
      ...(formData.has("selectedProgramOutcomeIds") ? {
      selectedProgramOutcomeIds: z.array(z.string().min(1)).max(100).parse(JSON.parse(String(formData.get("selectedProgramOutcomeIds")))),
      } : {}),
      choiceSelections: ChoiceSelectionsSchema.parse(JSON.parse(String(formData.get("choiceSelections") ?? "{}"))),
    };
    const courseDescription = formData.has("courseDescription") ? z.string().max(20000).parse(formData.get("courseDescription")) : undefined;
    const res = await fetch(`${API_BASE_URL}/v1/syllabus`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ ...body, ...selections, courseDescription }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      console.error("API error:", errorData);
      if (
        res.status === 409 &&
        typeof errorData?.data?.existingSyllabusId === "string"
      ) {
        return {
          success: false,
          duplicate: {
            message: String(errorData.message ?? ""),
            existingSyllabusId: errorData.data.existingSyllabusId,
          },
          formData: raw,
        };
      }
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message ||
          errorData.error || { api: [errorData] },
        formData: raw,
      };
    }

    const data = await res.json();

    updateTag("syllabus");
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
