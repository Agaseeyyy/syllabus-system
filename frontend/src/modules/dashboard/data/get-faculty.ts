import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";
import { API_BASE_URL } from "@/shared/config/constants";
import type { FacultyMember } from "@/shared/types/faculty";

export type GetFacultyResult =
  | { ok: true; data: FacultyMember[] }
  | { ok: false; error: string };

function getInitials(name: string): string {
  const parts = name
    .replace(/\./g, "")
    .split(/\s+/)
    .filter((p) => p.length > 0);
  const titles = new Set(["dr", "prof", "mr", "ms", "mrs", "engr", "arch"]);
  const significant = parts.filter((p) => !titles.has(p.toLowerCase()));
  const pick = significant.length ? significant : parts;
  const first = pick[0]?.[0] ?? "";
  const last = pick.length > 1 ? (pick[pick.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

type RawUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  title?: string | null;
  assignedCourses: string[];
  totalCourses: number;
  approvedCount: number;
  progress: number;
};

function mapToFacultyMember(user: RawUser): FacultyMember {
  return {
    id: user.id,
    initials: getInitials(user.name),
    name: user.name,
    email: user.email,
    role: user.title ?? user.role,
    assignedCourses: user.assignedCourses,
    completedCourses: user.approvedCount,
    totalCourses: user.totalCourses,
    progress: user.progress,
  };
}

export const getFaculty = cache(async (): Promise<GetFacultyResult> => {
  const user = await requireUser();
  if (!user) return { ok: false, error: "Unauthorized" };

  try {
    const cookieHeader = (await headers()).get("cookie") ?? "";
    const res = await fetch(`${API_BASE_URL}/v1/users?role=INSTRUCTOR`, {
      headers: { cookie: cookieHeader },
      cache: "no-store",
    });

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
