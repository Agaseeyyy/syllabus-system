"use server";

import { Template, TemplateConfigurationSchema } from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { REVALIDATE_PATH } from "@/modules/templates/lib/constants";
import {
  buildClassificationFromStructure,
  mergeEditedStructureIntoClassification,
  structureHasSourceMetadata,
} from "@/modules/templates/lib/helpers/classification/classification-transforms";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

export async function configureStructure(
  id: string,
  prevState: unknown,
  formData: FormData,
) {
  const raw = {
    name: formData.get("name"),
    description: formData.get("description"),
    structure: JSON.parse(String(formData.get("structure") ?? "{}")),
    lockedFields: JSON.parse(String(formData.get("lockedFields") ?? "{}")),
    defaultFields: JSON.parse(String(formData.get("defaultFields") ?? "{}")),
    classification: formData.get("classification")
      ? JSON.parse(String(formData.get("classification")))
      : null,
  };

  const validatedData = TemplateConfigurationSchema.safeParse(raw);

  if (!validatedData.success) {
    return { errors: validatedData.error.flatten().fieldErrors, formData: raw };
  }

  const validatedTemplate = Template.pick({
    name: true,
    description: true,
  })
    .partial()
    .safeParse({
      name: typeof raw.name === "string" ? raw.name : undefined,
      description:
        typeof raw.description === "string" ? raw.description : undefined,
    });

  if (!validatedTemplate.success) {
    return {
      errors: validatedTemplate.error.flatten().fieldErrors,
      formData: raw,
    };
  }

  try {
    if (validatedTemplate.data.name || validatedTemplate.data.description) {
      const templateFormData = new FormData();
      if (validatedTemplate.data.name) {
        templateFormData.append("name", validatedTemplate.data.name);
      }
      if (validatedTemplate.data.description !== undefined) {
        templateFormData.append(
          "description",
          validatedTemplate.data.description,
        );
      }

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}`,
        {
          method: "PUT",
          headers: { Cookie: (await headers()).get("cookie") ?? "" },
          body: templateFormData,
        },
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("API error:", errorData);
        return {
          success: false,
          errors: errorData.errors ||
            errorData.message || { api: ["Failed to update template details"] },
          formData: raw,
        };
      }
    }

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

      revalidatePath(REVALIDATE_PATH);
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
