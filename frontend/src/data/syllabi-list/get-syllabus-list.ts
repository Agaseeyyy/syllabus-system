"server-only";

import { API_BASE_URL } from "@/lib/contants";
import { headers } from "next/headers";
import { requireUser } from "../user/require-user";

export async function getSyllabusList() {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus`, {
      headers: await headers(),
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch syllabus list: ${res.statusText}`);
    }
    return await res.json();
  } catch (err) {
    console.error(err);
    throw err;
  }
}
