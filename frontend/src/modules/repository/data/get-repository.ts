"server-only";

import { Repository } from "@/modules/repository/types";
import { API_BASE_URL } from "@/shared/config/constants";
import { headers } from "next/headers";
import { requireUser } from "@/modules/auth/data/require-user";

export async function getRepository(id: string): Promise<Repository> {
  requireUser();
  try {
    const response = await fetch(`${API_BASE_URL}/v1/repository/${id}`, {
      headers: await headers(),
    });
    if (!response.ok) {
      throw new Error("Failed to fetch repository" + response.statusText);
    }

    return await response.json();
  } catch (error) {
    console.error(error);
    throw error;
  }
}
