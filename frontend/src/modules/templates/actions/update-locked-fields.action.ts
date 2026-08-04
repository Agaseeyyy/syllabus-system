"use server";

import { TemplateConfigurationSchema } from "@syllabus-system/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { REVALIDATE_PATH } from "@/modules/templates/lib/constants";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function updateLockedFields(
  id: string,
  prevState: unknown,
  formData: FormData,
) {
  await requireUser();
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

    revalidatePath(REVALIDATE_PATH);
    return { success: true };
  } catch (err) {
    console.error("Network error:", err);
    return {
      success: false,
      errors: { network: ["Network error occurred"], formData: raw },
    };
  }
}
