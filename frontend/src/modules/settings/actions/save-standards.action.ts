"use server";

import { updateTag } from "next/cache";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import type {
  ChoiceCatalog,
  CourseOutcomeCatalog,
  ProgramStandards,
  Signatory,
} from "../types/standards";
import {
  ChoiceCatalogInputSchema,
  CourseOutcomeCatalogInputSchema,
  ProgramSyllabusSettingsInputSchema,
  SharedSyllabusPoliciesSchema,
} from "@syllabus-system/shared";

async function save(path: string, body: unknown, method = "PATCH") {
  try {
    const response = await fetch(`${API_BASE_URL}/v1/settings${path}`, {
      method,
      headers: await authHeaders(),
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok)
      return {
        ok: false as const,
        error: data.message ?? data.error ?? "Could not save standards. Refresh and retry.",
      };
    updateTag("settings");
    updateTag("syllabus-standards");
    updateTag("syllabus");
    updateTag("templates");
    return { ok: true as const };
  } catch {
    return {
      ok: false as const,
      error: "Could not connect to the server. Retry saving your changes.",
    };
  }
}

export async function saveCourseOutcomeCatalog(
  input: Pick<CourseOutcomeCatalog, "programId" | "courseId" | "items" | "revision">,
) {
  await requireUser(["ADMIN", "PC"]);
  const validated = CourseOutcomeCatalogInputSchema.safeParse(input);
  if (!validated.success) {
    return {
      ok: false as const,
      error: validated.error.issues[0]?.message ?? "Check the course outcomes.",
    };
  }
  return save("/course-outcomes", validated.data, "PUT");
}

export async function saveProgramStandards(input: ProgramStandards) {
  await requireUser(["ADMIN", "STAFF", "PC"]);
  if (!input.programId || !Number.isInteger(input.revision))
    return { ok: false as const, error: "Select a program and reload its current settings." };
  const validated = ProgramSyllabusSettingsInputSchema.safeParse(input);
  if (!validated.success)
    return {
      ok: false as const,
      error: validated.error.issues[0]?.message ?? "Check the outcome catalog.",
    };
  return save(`/programs/${encodeURIComponent(input.programId)}/syllabus`, validated.data);
}

export async function saveChoiceCatalog(input: ChoiceCatalog, isNew: boolean) {
  await requireUser(["ADMIN", "STAFF", "PC"]);
  if (!input.key.trim() || !input.label.trim() || !Array.isArray(input.options))
    return { ok: false as const, error: "Enter a list key, label, and options." };
  const validated = ChoiceCatalogInputSchema.safeParse(input);
  if (!validated.success)
    return {
      ok: false as const,
      error: validated.error.issues[0]?.message ?? "Check the selection list.",
    };
  return save(
    isNew ? "/choice-catalogs" : `/choice-catalogs/${encodeURIComponent(input.id)}`,
    validated.data,
    isNew ? "POST" : "PATCH",
  );
}

export async function saveSharedStandards(input: {
  defaultTemplateId: string | null;
  sharedSignatories: { dean: Signatory };
  standardsRevision: number;
}) {
  await requireUser(["ADMIN", "STAFF"]);
  return save("", input);
}

export async function saveSyllabusPolicies(input: {
  gradingProfiles?: import("@syllabus-system/shared").GradingProfiles;
  requirementSchedules?: import("@syllabus-system/shared").RequirementSchedules;
  standardsRevision: number;
}) {
  await requireUser(["ADMIN", "STAFF"]);
  const validated = SharedSyllabusPoliciesSchema.safeParse(input);
  if (!validated.success) return { ok: false as const, error: validated.error.issues[0]?.message ?? "Check the syllabus policies." };
  return save("", validated.data);
}
