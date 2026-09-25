"use server";

import { Template } from "@syllabus-system/shared";

import {
  submitTemplateFile,
  type TemplateActionResult,
} from "@/modules/templates/lib/submit-template-file";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function createTemplate(
  prevState: unknown,
  formData: FormData,
): Promise<TemplateActionResult> {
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

  const submit = await submitTemplateFile({
    method: "POST",
    path: "/api/v1/templates",
    name: validatedData.data.name,
    description: validatedData.data.description,
    file,
    failureMessage: "Could not upload template. Try again.",
    raw,
  });

  if (!submit.ok) return submit.result;

  return {
    success: true,
    structure: submit.resource.structure,
    lockedFields: submit.resource.lockedFields ?? {},
    templateId: submit.resource.id,
  };
}
