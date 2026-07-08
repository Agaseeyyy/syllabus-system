"use server";

import { createTemplate } from "./create-template.action";
import { updateTemplate } from "./update-template.action";

export async function uploadTemplate(prevState: unknown, formData: FormData) {
  const rawId = formData.get("templateId");
  const id =
    typeof rawId === "string" && rawId.trim() !== "" ? rawId.trim() : undefined;
  if (id) {
    return updateTemplate(id, prevState, formData);
  }
  return createTemplate(prevState, formData);
}
