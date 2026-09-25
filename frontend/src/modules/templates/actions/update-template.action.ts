"use server";

import { Template } from "@syllabus-system/shared";

import {
  submitTemplateFile,
  type TemplateActionResult,
} from "@/modules/templates/lib/submit-template-file";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function updateTemplate(
  id: string,
  prevState: unknown,
  formData: FormData,
): Promise<TemplateActionResult> {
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

  const submit = await submitTemplateFile({
    method: "PUT",
    path: `/api/v1/templates/${id}`,
    name: validatedData.data.name,
    description: validatedData.data.description,
    file,
    failureMessage: "Could not replace template. Try again.",
    raw,
  });

  if (!submit.ok) return submit.result;

  return {
    success: true,
    structure: submit.resource?.structure,
    lockedFields: submit.resource?.lockedFields ?? {},
    templateId: submit.resource?.id ?? id,
  };
}
