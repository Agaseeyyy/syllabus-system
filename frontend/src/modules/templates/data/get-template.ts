"server-only";

import { API_BASE_URL } from "@/shared/config/constants";
import { headers } from "next/headers";
import { requireUser } from "@/modules/auth/data/require-user";

export async function getTemplateById(id: string) {
  await requireUser();
  try {
    const response = await fetch(`${API_BASE_URL}/v1/templates/${id}`, {
      headers: await headers(),
    });

    if (!response.ok)
      throw new Error(`Failed to fetch template: ${response.statusText}`);

    const responseData = await response.json();
    return {
      template: responseData,
    };
  } catch (err) {
    console.error(err);
    throw err;
  }
}
