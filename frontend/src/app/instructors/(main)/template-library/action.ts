"use server";
import { Template, TemplateConfigurationSchema } from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

export async function updateTemplate(
  id: string,
  prevState: unknown,
  formData: FormData,
) {
  if (!id) {
    return {
      success: false,
      errors: { api: ["Template id is required"] },
    };
  }

  const raw = {
    name: formData.get("name"),
    description: formData.get("description"),
  };

  const validatedData = Template.pick({
    name: true,
    description: true,
  }).safeParse(raw);

  if (!validatedData.success) {
    return { errors: validatedData.error.flatten().fieldErrors, formData: raw };
  }

  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return {
      errors: {
        file: ["A new .docx file is required to replace this template"],
      },
      formData: raw,
    };
  }

  const apiFormData = new FormData();
  apiFormData.append("name", validatedData.data.name);
  apiFormData.append("description", validatedData.data.description || "");
  apiFormData.append("file", file);

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}`,
      {
        method: "PUT",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        body: apiFormData,
      },
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to update template"] },
        formData: raw,
      };
    }

    const responseData = await response.json();
    revalidatePath("/instructors/template-library");

    return {
      success: true,
      structure: responseData.resource?.structure,
      lockedFields: responseData.resource?.lockedFields ?? {},
      templateId: responseData.resource?.id ?? id,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"], formData: raw },
    };
  }
}

export async function uploadTemplate(prevState: unknown, formData: FormData) {
  const rawId = formData.get("templateId");
  const id =
    typeof rawId === "string" && rawId.trim() !== "" ? rawId.trim() : undefined;
  if (id) {
    return updateTemplate(id, prevState, formData);
  }
  return createTemplate(prevState, formData);
}

export async function createTemplate(prevState: unknown, formData: FormData) {
  const raw = {
    name: formData.get("name"),
    description: formData.get("description"),
  };

  const validatedData = Template.safeParse(raw);

  if (!validatedData.success) {
    return { errors: validatedData.error.flatten().fieldErrors, formData: raw };
  }

  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return {
      errors: { file: ["File is required"] },
      formData: raw,
    };
  }

  const apiFormData = new FormData();
  apiFormData.append("name", validatedData.data.name);
  apiFormData.append("description", validatedData.data.description || "");
  apiFormData.append("file", file);

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates`,
      {
        method: "POST",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        body: apiFormData,
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to create template"] },
        formData: raw,
      };
    }

    const responseData = await response.json();
    revalidatePath("/instructors/template-library");

    return {
      success: true,
      structure: responseData.resource.structure,
      lockedFields: responseData.resource.lockedFields ?? {},
      templateId: responseData.resource.id,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"], formData: raw },
    };
  }
}

export async function deleteTemplate(id: string, prevState: unknown) {
  if (!id) {
    return {
      success: false,
      errors: "Template id is required",
    };
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}`,
      {
        method: "DELETE",
        headers: await headers(),
      },
    );

    if (!response.ok) {
      const contentType = response.headers.get("content-type") ?? "";
      const errorData = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
      console.error("API error:", errorData);
      return {
        success: false,
        errors:
          typeof errorData === "string"
            ? errorData
            : errorData.errors ||
              errorData.message ||
              "Failed to delete template",
      };
    }

    revalidatePath("/instructors/template-library");
    return { success: true };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}

export async function getLockedFields(id: string) {
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}/locked-fields`,
      {
        headers: await headers(),
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to fetch locked fields"] },
      };
    }

    const responseData = await response.json();
    return {
      success: true,
      lockedFields: responseData.lockedFields,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}

export async function getStructureAndLockedFields(id: string) {
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}/structure`,
      {
        headers: await headers(),
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to fetch template structure"] },
      };
    }

    const responseData = await response.json();
    return {
      success: true,
      structure: responseData.structure,
      lockedFields: responseData.lockedFields,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}

export async function updateLockedFields(
  id: string,
  prevState: unknown,
  formData: FormData,
) {
  const raw = {
    lockedFields: JSON.parse(String(formData.get("lockedFields") ?? "{}")),
  };

  const validatedData = TemplateConfigurationSchema.partial({
    structure: true,
  }).safeParse(raw);

  if (!validatedData.success) {
    return { errors: validatedData.error.flatten().fieldErrors, formData: raw };
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}/locked-fields`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: (await headers()).get("cookie") ?? "",
        },
        body: JSON.stringify({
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
          errorData.message || { api: ["Failed to update locked fields"] },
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

export async function configureStructure(
  id: string,
  prevState: unknown,
  formData: FormData,
) {
  const raw = {
    structure: JSON.parse(String(formData.get("structure") ?? "{}")),
    lockedFields: JSON.parse(String(formData.get("lockedFields") ?? "{}")),
  };

  const validatedData = TemplateConfigurationSchema.safeParse(raw);

  if (!validatedData.success) {
    return { errors: validatedData.error.flatten().fieldErrors, formData: raw };
  }

  try {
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

/**
 * Analyze a DOCX template using AI.
 * Returns semantic structure + classification suggestions.
 */
export async function analyzeTemplate(prevState: unknown, formData: FormData) {
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return {
      success: false,
      errors: { file: ["File is required for analysis"] },
    };
  }

  const apiFormData = new FormData();
  apiFormData.append("file", file);

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/analyze`,
      {
        method: "POST",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        body: apiFormData,
      },
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to analyze template"] },
      };
    }

    const responseData = await response.json();
    return {
      success: true,
      semanticStructure: responseData.semanticStructure,
      classification: responseData.classification,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}

/**
 * Apply AI classification to a template.
 * Updates the template structure with suggested tags.
 */
export async function applyTagsToTemplate(
  templateId: string,
  classification: unknown,
) {
  if (!templateId) {
    return {
      success: false,
      errors: { api: ["Template ID is required"] },
    };
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${templateId}/apply-tags`,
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
          errorData.message || { api: ["Failed to apply tags"] },
      };
    }

    revalidatePath("/instructors/template-library");
    return { success: true };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}
