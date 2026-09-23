"use server";

import { Template } from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { REVALIDATE_PATHS } from "@/modules/templates/lib/constants";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function updateTemplate(
  id: string,
  prevState: unknown,
  formData: FormData,
) {
  await requireUser([ROLES.STAFF, ROLES.PC, ROLES.ADMIN]);
  if (!id) {
    return {
      success: false,
      errors: { api: ["Template ID is required."] },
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
        file: ["Select a new .docx file to replace this template."],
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
          errorData.message || { api: ["Could not replace template. Try again."] },
        formData: raw,
      };
    }

    const responseData = await response.json();
    for (const path of REVALIDATE_PATHS) revalidatePath(path);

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
      errors: { network: ["Network error. Check your connection and try again."], formData: raw },
    };
  }
}
