"use server";

import { Template } from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { REVALIDATE_PATHS } from "@/modules/templates/lib/constants";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function createTemplate(prevState: unknown, formData: FormData) {
  await requireUser([ROLES.STAFF, ROLES.PC, ROLES.ADMIN]);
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
      errors: { file: ["Select a .docx file to upload."] },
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
          errorData.message || { api: ["Could not upload template. Try again."] },
        formData: raw,
      };
    }

    const responseData = await response.json();
    for (const path of REVALIDATE_PATHS) revalidatePath(path);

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
      errors: { network: ["Network error. Check your connection and try again."], formData: raw },
    };
  }
}
