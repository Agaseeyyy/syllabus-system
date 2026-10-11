"use server";

import { TemplateConfigurationSchema } from "@syllabus-system/shared";
import { revalidatePath, revalidateTag, updateTag } from "next/cache";

import { REVALIDATE_PATHS } from "@/modules/templates/lib/constants";
import { parseApiErrors } from "@/modules/templates/utils/api-errors";
import {
  buildClassificationFromStructure,
  mergeEditedStructureIntoClassification,
  structureHasSourceMetadata,
} from "@/modules/templates/utils/classification/classification-transforms";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function configureStructure(
  id: string,
  prevState: unknown,
  formData: FormData,
) {
  await requireUser([ROLES.STAFF, ROLES.PC, ROLES.ADMIN]);
  const raw = {
    structure: JSON.parse(String(formData.get("structure") ?? "{}")),
    lockedFields: JSON.parse(String(formData.get("lockedFields") ?? "{}")),
    classification: formData.get("classification")
      ? JSON.parse(String(formData.get("classification")))
      : null,
  };

  const validatedData = TemplateConfigurationSchema.safeParse(raw);

  if (!validatedData.success) {
    return { errors: validatedData.error.flatten().fieldErrors, formData: raw };
  }

  try {
    const canCompileFromStructure = structureHasSourceMetadata(
      validatedData.data.structure,
    );

    if (raw.classification || canCompileFromStructure) {
      const baseClassification = raw.classification
        ? mergeEditedStructureIntoClassification(
            raw.classification,
            validatedData.data.structure,
            validatedData.data.lockedFields,
          )
        : buildClassificationFromStructure(
            validatedData.data.structure,
            validatedData.data.lockedFields,
          );
      const classification = validatedData.data.structure.analysisPending === false
        ? { ...baseClassification, revisionAnalysisReviewed: true }
        : baseClassification;

      const response = await fetch(
        `${API_BASE_URL}/v1/templates/${encodeURIComponent(id)}/compile`,
        {
          method: "POST",
          headers: await authHeaders(),
          body: JSON.stringify({ classification }),
        },
      );

      if (!response.ok) {
        return {
          success: false,
          errors: await parseApiErrors(response, "Failed to compile template"),
          formData: raw,
        };
      }
      const data = await response.json();

      // Bust the tagged template reads alongside the path revalidation:
      // updateTag for read-your-own-writes, "max" profile for background
      // convergence in other sessions.
      updateTag("templates");
      updateTag("syllabus");
      revalidateTag("templates", "max");
      for (const path of REVALIDATE_PATHS) revalidatePath(path);
      return { success: true, templateId: data.resource?.id ?? data.resources?.id ?? id };
    }

    const response = await fetch(
      `${API_BASE_URL}/v1/templates/${encodeURIComponent(id)}/structure`,
      {
        method: "PATCH",
        headers: await authHeaders(),
        body: JSON.stringify({
          structure: validatedData.data.structure,
          lockedFields: validatedData.data.lockedFields,
        }),
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to configure template"] },
        formData: raw,
      };
    }
    const data = await response.json();

    // Structure edits change template rows and the detail/config routes
    // render them, so bust both the tagged template reads and the paths:
    // updateTag for read-your-own-writes, "max" profile for background
    // convergence in other sessions.
    updateTag("templates");
    updateTag("syllabus");
    revalidateTag("templates", "max");
    for (const path of REVALIDATE_PATHS) revalidatePath(path);

    return { success: true, templateId: data.resource?.id ?? data.resources?.id ?? id };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"], formData: raw },
    };
  }
}
