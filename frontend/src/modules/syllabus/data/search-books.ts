"use server";

import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";

import { readApiError } from "@/modules/syllabus/utils/api-error";

/**
 * Book lookup search result — same shape as the backend serialises.
 *
 * `citation` is rendered server-side from the same canonical form the AI
 * reference pipeline writes, so a book added by hand produces a Section VI
 * line that resolves back to this catalog record when references are verified.
 * The bibliographic fields stay available for display.
 */
export type BookSourceTag = "CSPC_LIBRARY" | "OPEN_ALEX" | "OAPEN";

export type BookSearchResult = {
  title: string;
  authors: string[];
  year: number | null;
  publisher: string | null;
  isbn13: string | null;
  /** Catalog record identity; the handle sent back when targeting generation. */
  id?: string;
  subtitle?: string | null;
  /** Catalog sources holding this record, e.g. ["CSPC_LIBRARY", "OPEN_ALEX"]. */
  sourceTags?: string[];
  sourceUrls?: string[];
  description?: string | null;
  tableOfContents?: string[];
  /** Campus shelf location, for a physical library copy. */
  libraryLocation?: string | null;
  /** Campus call number, for a physical library copy. */
  callNumber?: string | null;
  /** Pre-rendered bibliography line (canonical catalog citation form). */
  citation?: string | null;
};

/**
 * Server action: POST /api/v1/book-lookup/search.
 * Forwards the session cookie to authenticate the backend request.
 */
export async function searchBooks(
  query: string,
  maxResults?: number,
  sourceTags?: BookSourceTag[],
): Promise<{ ok: true; books: BookSearchResult[] } | { ok: false; error: string }> {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/book-lookup/search`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        query,
        ...(maxResults !== undefined ? { maxResults } : {}),
        ...(sourceTags?.length ? { sourceTags } : {}),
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
