"use server";

import { TemplateConfigurationSchema } from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { REVALIDATE_PATHS } from "@/modules/templates/lib/constants";
import {
  buildClassificationFromStructure,
  mergeEditedStructureIntoClassification,
  structureHasSourceMetadata,
} from "@/modules/templates/utils/classification/classification-transforms";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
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
      const classification = raw.classification
        ? mergeEditedStructureIntoClassification(
            raw.classification,
            validatedData.data.structure,
            validatedData.data.lockedFields,
          )
        : buildClassificationFromStructure(
            validatedData.data.structure,
            validatedData.data.lockedFields,
          );

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}/compile`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: (await headers()).get("cookie") ?? "",
          },
          body: JSON.stringify({ classification }),
        },
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("API error:", errorData);
        return {
          success: false,
          errors: errorData.errors ||
            errorData.message || { api: ["Failed to compile template"] },
          formData: raw,
        };
      }

      for (const path of REVALIDATE_PATHS) revalidatePath(path);
      return { success: true };
    }

    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}/structure`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: (await headers()).get("cookie") ?? "",
        },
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

    return { success: true };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"], formData: raw },
    };
  }
}
