"server-only";

import { API_BASE_URL } from "@/shared/config/constants";
import { headers } from "next/headers";
import { requireUser } from "@/modules/auth/data/require-user";

export async function getTemplates() {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/templates`, {
      headers: await headers(),
    });
    if (!res.ok)
      throw new Error(`"Failed to fetch templates:  ${res.statusText}`);
    const templateData = await res.json();
    return { templates: templateData };
  } catch (err) {
    console.error(err);
    throw err;
  }
}
