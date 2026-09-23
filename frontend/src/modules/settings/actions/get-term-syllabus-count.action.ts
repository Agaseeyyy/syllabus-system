"use server";

import { headers } from "next/headers";
import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function getTermSyllabusCount(
  academicYear: string,
  semester?: string,
): Promise<number> {
  await requireUser([ROLES.ADMIN, ROLES.STAFF]);
  try {
    const params = new URLSearchParams({ academicYear });
    if (semester) params.set("semester", semester);
    const res = await fetch(
      `${API_BASE_URL}/v1/repository/term-count?${params.toString()}`,
      {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
      },
    );
    if (!res.ok) return 0;
    const data = await res.json().catch(() => ({}));
    return typeof data.count === "number" ? data.count : 0;
  } catch {
    return 0;
  }
}
