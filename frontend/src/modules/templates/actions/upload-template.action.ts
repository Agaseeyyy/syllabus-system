"use server";

import { createTemplate } from "./create-template.action";
import { updateTemplate } from "./update-template.action";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function uploadTemplate(prevState: unknown, formData: FormData) {
  await requireUser([ROLES.STAFF, ROLES.PC, ROLES.ADMIN]);
  const rawId = formData.get("templateId");
  const id =
    typeof rawId === "string" && rawId.trim() !== "" ? rawId.trim() : undefined;
  if (id) {
    return updateTemplate(id, prevState, formData);
  }
  return createTemplate(prevState, formData);
}
