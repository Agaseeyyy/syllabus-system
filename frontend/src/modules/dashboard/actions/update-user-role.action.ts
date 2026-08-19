"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function updateUserRole(
  userId: string,
  role: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireUser();
    const headerList = await headers();
    const cookieHeader = headerList.get("cookie") ?? "";

    const res = await fetch(`${API_BASE_URL}/v1/users/${userId}/role`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        cookie: cookieHeader,
      },
      body: JSON.stringify({ role }),
    });

    if (!res.ok) {
      const text = await res.text();
      return { ok: false, error: text || `API Error: ${res.statusText}` };
    }

    revalidatePath("/program-chair/faculty");
    revalidatePath("/dean-staff/faculty");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
