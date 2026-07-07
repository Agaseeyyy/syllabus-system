"server-only";

import {
  Repository,
  RepositoryItem,
} from "@/modules/repository/types";
import { API_BASE_URL } from "@/shared/config/constants";
import { headers } from "next/headers";
import { requireUser } from "@/modules/auth/data/require-user";

export async function getRepositoryPreview(id: string): Promise<Repository> {
  await requireUser();
  try {
    const response = await fetch(
      API_BASE_URL + `/v1/repository/${id}/preview`,
      {
        headers: await headers(),
      },
    );
    if (!response.ok) {
      throw new Error("Failed to fetch repository" + response.statusText);
    }

    return await response.json();
  } catch (error) {
    console.error(error);
    throw error;
  }
}
