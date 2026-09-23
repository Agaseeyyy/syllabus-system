"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export async function updateUserRole(
  userId: string,
  role: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireUser([ROLES.PC, ROLES.STAFF]);
    if (
      session.user.role !== ROLES.PC &&
      session.user.role !== ROLES.STAFF &&
      session.user.role !== ROLES.ADMIN
    ) {
      return { ok: false, error: "Only program chairs and dean staff can change user roles." };
    }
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
      let message = "";
      try {
        const data = (await res.json()) as { message?: string; error?: string };
        message = data.message ?? data.error ?? "";
      } catch {
        message = await res.text();
      }
      return { ok: false, error: message || `API Error: ${res.statusText}` };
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
