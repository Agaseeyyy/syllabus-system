"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";

export type CommentAnchor = {
  pageNumber: number;
  selectedText: string;
  sectionPath?: string;
  boundingRect?: { top: number; left: number; width: number; height: number; pageNumber: number };
  rects?: Array<{ top: number; left: number; width: number; height: number; pageNumber: number }>;
};

export type RevisionNote = {
  sectionPath: string;
  message: string;
  anchorJson?: CommentAnchor;
};

export type ActivityLog = {
  id: string;
  action: string;
  note: string | null;
  sectionPath: string | null;
  anchorJson?: CommentAnchor | null;
  changes: unknown;
  resolvedById: string | null;
  createdAt: string;
};

/** Minimal shape needed to render a comment highlight in the PDF viewer. */
export type PdfComment = {
  id: string;
  note?: string | null;
  anchorJson?: CommentAnchor | null;
};

function authHeaders() {
  return headers().then((h) => ({
    "Content-Type": "application/json",
    Cookie: h.get("cookie") ?? "",
  }));
}

export async function submitSyllabus(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/submit`, {
      method: "POST",
      headers: await authHeaders(),
    });
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/program-chair/review-queue/${id}`);
    revalidatePath(`/instructors/syllabi-list/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to submit syllabus for review" };
  }
}

export async function approveSyllabus(
  id: string,
  note?: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/approve`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ note }),
    });
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/program-chair/review-queue/${id}`);
    revalidatePath(`/instructors/syllabi-list/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to approve syllabus" };
  }
}

export async function requestRevision(
  id: string,
  notes: RevisionNote[],
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/request-revision`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ notes }),
    });
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/program-chair/review-queue/${id}`);
    revalidatePath(`/instructors/syllabi-list/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to request revision" };
  }
}

export async function resolveComment(
  id: string,
  activityLogId: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/resolve-revisions`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ activityLogId }),
    });
    if (!res.ok) return { ok: false, error: `API Error: ${res.statusText}` };
    revalidatePath(`/instructors/syllabi-list/${id}`);
    revalidatePath(`/program-chair/review-queue/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Unable to resolve comment" };
  }
}

export async function fetchActivity(id: string): Promise<ActivityLog[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/activity`, {
      headers: await authHeaders(),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.resources ?? []) as ActivityLog[];
  } catch (error) {
    console.error(error);
    return [];
  }
}

export async function fetchComments(id: string): Promise<ActivityLog[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}/comments`, {
      headers: await authHeaders(),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.resources ?? []) as ActivityLog[];
  } catch (error) {
    console.error(error);
    return [];
  }
}
