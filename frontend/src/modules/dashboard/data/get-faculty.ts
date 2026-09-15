import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { getInitials } from "@/shared/utils/initials";
import type { FacultyMember } from "@/shared/types/faculty";

export type GetFacultyResult =
  | { ok: true; data: FacultyMember[] }
  | { ok: false; error: string };

type RawUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  image?: string | null;
  title?: string | null;
  assignedCourses?: string[];
  totalCourses?: number;
  approvedCount?: number;
  progress?: number;
};

function mapToFacultyMember(user: RawUser): FacultyMember {
  return {
    id: user.id,
    initials: getInitials(user.name),
    name: user.name,
    email: user.email,
    role: user.title ?? user.role,
    image: user.image ?? null,
    assignedCourses: user.assignedCourses ?? [],
    completedCourses: user.approvedCount ?? 0,
    totalCourses: user.totalCourses ?? 0,
    progress: user.progress ?? 0,
  };
}

export const getFaculty = cache(async (): Promise<GetFacultyResult> => {
  const user = await requireUser();
  if (!user) return { ok: false, error: "Unauthorized" };

  try {
    const cookieHeader = (await headers()).get("cookie") ?? "";
    // The comma-separated role list hits the stats branch of the users
    // endpoint (assigned/approved course counts). PCs teach too, so they are
    // listed alongside instructors.
    const res = await fetch(
      `${API_BASE_URL}/v1/users?role=${encodeURIComponent("INSTRUCTOR,PC")}`,
      {
        headers: { cookie: cookieHeader },
        cache: "no-store",
      },
    );

    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to fetch faculty: ${res.statusText}`,
      };
    }

    const body = (await res.json()) as { users: RawUser[] };

    return { ok: true, data: body.users.map(mapToFacultyMember) };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
});
