"use server";
import { Template, TemplateConfigurationSchema } from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { TemplateStructure } from "./type";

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

export async function analyzeTemplateById(templateId: string) {
  if (!templateId) {
    return {
      success: false,
      errors: { api: ["Template ID is required"] },
    };
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${templateId}/analyze`,
      {
        method: "POST",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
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

    revalidatePath("/dean-staff/template-library");
    return { success: true };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
}

export async function getTemplates() {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates`,
      {
        cache: "no-store",
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
      },
    );
    if (!res.ok) throw new Error(`API error ${res.status}`);
    const templateData = await res.json();
    return { templates: templateData };
  } catch (err) {
    console.error("Error loading template data:", err);
  }
}

export async function getTemplateById(id: string) {
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/api/v1/templates/${id}`,
      {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
      },
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error("API error:", errorData);
      return {
        success: false,
        errors: errorData.errors ||
          errorData.message || { api: ["Failed to fetch template"] },
      };
    }

    const responseData = await response.json();
    return {
      success: true,
      template: responseData,
    };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"] },
    };
  }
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
    revalidatePath("/dean-staff/template-library");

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
    revalidatePath("/dean-staff/template-library");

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
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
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

    revalidatePath("/dean-staff/template-library");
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
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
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
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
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
      fileHasStructure: responseData.fileHasStructure,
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

    revalidatePath("/dean-staff/template-library");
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
    defaultFields: JSON.parse(String(formData.get("defaultFields") ?? "{}")),
    classification: formData.get("classification")
      ? JSON.parse(String(formData.get("classification")))
      : null,
  };

  const validatedData = TemplateConfigurationSchema.safeParse(raw);

  if (!validatedData.success) {
    return { errors: validatedData.error.flatten().fieldErrors, formData: raw };
  }

  const mergedFields = mergeFieldStates(
    raw.defaultFields,
    validatedData.data.lockedFields,
  );

  console.log(
    "[Frontend action] submitted lockedFields:",
    JSON.stringify(mergedFields, null, 2),
  );

  try {
    const canCompileFromStructure = structureHasSourceMetadata(
      validatedData.data.structure,
    );

    if (raw.classification || canCompileFromStructure) {
      const classification = raw.classification
        ? mergeEditedStructureIntoClassification(
            raw.classification,
            validatedData.data.structure,
            mergedFields,
          )
        : buildClassificationFromStructure(
            validatedData.data.structure,
            mergedFields,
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

      revalidatePath("/dean-staff/template-library");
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
          lockedFields: mergedFields,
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

function mergeFieldStates(
  defaultFields: Record<string, unknown>,
  lockedFields: Record<string, unknown>,
) {
  const merged = cloneFieldState(defaultFields);

  for (const [name, value] of Object.entries(lockedFields ?? {})) {
    const defaultValue = merged[name];

    if (Array.isArray(value) && Array.isArray(defaultValue)) {
      merged[name] = mergeLoopFieldStates(defaultValue, value);
      continue;
    }

    merged[name] = value;
  }

  return merged;
}

function mergeLoopFieldStates(
  defaults: Array<Record<string, unknown>>,
  overrides: Array<Record<string, unknown>>,
) {
  const maxLength = Math.max(defaults.length, overrides.length);
  const merged: Array<Record<string, unknown>> = [];

  for (let index = 0; index < maxLength; index += 1) {
    const defaultRow = isPlainObject(defaults[index]) ? defaults[index] : {};
    const overrideRow = isPlainObject(overrides[index]) ? overrides[index] : {};
    merged.push(mergeLoopRowState(defaultRow, overrideRow));
  }

  return merged;
}

function mergeLoopRowState(
  defaultRow: Record<string, unknown>,
  overrideRow: Record<string, unknown>,
) {
  const merged = cloneFieldState(defaultRow);

  for (const [key, value] of Object.entries(overrideRow)) {
    const defaultValue = merged[key];

    if (
      Array.isArray(value) &&
      Array.isArray(defaultValue) &&
      value.every(isPlainObject) &&
      defaultValue.every(isPlainObject)
    ) {
      merged[key] = mergeLoopFieldStates(
        defaultValue as Array<Record<string, unknown>>,
        value as Array<Record<string, unknown>>,
      );
      continue;
    }

    merged[key] = value;
  }

  return merged;
}

function cloneFieldState(value: Record<string, unknown>) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function structureHasSourceMetadata(structure: TemplateStructure) {
  return (
    (structure.variables ?? []).some((variable) => Boolean(variable.source)) ||
    (structure.loops ?? []).some(
      (loop) =>
        Boolean(loop.source) &&
        (loop.fields ?? []).some((field) => Boolean(field.name)),
    )
  );
}

function buildClassificationFromStructure(
  structure: TemplateStructure,
  lockedFields: Record<string, unknown>,
) {
  return {
    variables: (structure.variables ?? []).map((variable) => ({
      ...variable,
      locked: Boolean(variable.locked),
    })),
    loops: (structure.loops ?? []).map((loop) => ({
      ...loop,
      minRows: loop.minRows ?? 1,
      maxRows: loop.maxRows ?? 40,
      fields: (loop.fields ?? []).map((field) => ({
        ...field,
        locked: Boolean(field.locked),
      })),
    })),
    lockedFields: Object.entries(lockedFields ?? {})
      .filter(([, value]) => typeof value === "string" || Array.isArray(value))
      .map(([name, value]) => ({ name, value })),
    removeBlocks: (structure as any).removeBlocks,
  };
}

function mergeEditedStructureIntoClassification(
  classification: any,
  structure: any,
  lockedFields: Record<string, unknown>,
) {
  const originalVariables = new Map<string, any>(
    (classification.variables ?? []).map((variable: any) => [
      variable.name,
      variable,
    ]),
  );
  const originalLoops = new Map<string, any>(
    (classification.loops ?? []).map((loop: any) => [loop.name, loop]),
  );

  return {
    ...classification,
    variables: (structure.variables ?? []).flatMap((variable: any) => {
      const original = originalVariables.get(variable.name);
      if (!original?.source) return [];

      return [
        {
          ...original,
          name: variable.name,
          locked: Boolean(variable.locked),
          defaultOnly: variable.defaultOnly ?? original.defaultOnly,
          binding: variable.locked
            ? original.binding || "locked_value"
            : "user_input",
        },
      ];
    }),
    loops: (structure.loops ?? []).flatMap((loop: any) => {
      const original = originalLoops.get(loop.name);
      if (!original?.source) return [];

      const originalFields = new Map<string, any>(
        (original.fields ?? []).map((field: any) => [field.name, field]),
      );

      return [
        {
          ...original,
          name: loop.name,
          minRows: loop.minRows ?? original.minRows ?? 1,
          maxRows: loop.maxRows ?? original.maxRows ?? 40,
          defaultOnly: loop.defaultOnly ?? original.defaultOnly,
          fields: (loop.fields ?? []).flatMap((field: any) => {
            const originalField = originalFields.get(field.name);
            return [
              {
                ...(originalField ?? {}),
                name: field.name,
                label: field.label ?? originalField?.label,
                cellIndex: field.cellIndex ?? originalField?.cellIndex,
                binding: field.binding ?? originalField?.binding,
                locked: Boolean(field.locked),
              },
            ];
          }),
        },
      ];
    }),
    lockedFields: Object.entries(lockedFields)
      .filter(([, value]) => typeof value === "string" || Array.isArray(value))
      .map(([name, value]) => ({ name, value })),
  };
}
