"use server";

import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";

import { readApiError } from "@/modules/syllabus/utils/api-error";

/**
 * Book lookup search result — same shape as the backend serialises.
 */
export type BookSearchResult = {
  title: string;
  authors: string[];
  year: number | null;
  publisher: string | null;
  isbn13: string | null;
};

/**
 * Server action: POST /api/v1/book-lookup/search.
 * Forwards the session cookie to authenticate the backend request.
 */
export async function searchBooksAction(
  query: string,
  maxResults?: number,
): Promise<{ ok: true; books: BookSearchResult[] } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/book-lookup/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({
        query,
        ...(maxResults !== undefined ? { maxResults } : {}),
      }),
    });

    if (!res.ok) {
      const error = await readApiError(res);
      return { ok: false, error };
    }

    const body = await res.json();
    return { ok: true, books: body.books ?? [] };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Unable to search books",
    };
  }
}