import "server-only";

import { ROLES } from "@/shared/constants/roles";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";

export type AdminBook = {
  id: string;
  title: string;
  subtitle?: string | null;
  isbn13?: string | null;
  publisher?: string | null;
  publishYear?: number | null;
  sourceTags?: string[] | null;
  authors: { id: string; name: string }[];
  chunkCount: number;
  createdAt: string;
  embeddedAt?: string | null;
};

type GetBooksResult =
  | { ok: true; books: AdminBook[]; total: number; page: number; pageSize: number }
  | { ok: false; error: string };

type BooksResponseBody = {
  books?: (Omit<AdminBook, "sourceTags"> & { sourceTags?: unknown })[];
  pagination?: { page?: number; pageSize?: number; total?: number };
};

export type BooksQuery = {
  page?: number;
  pageSize?: number;
  query?: string;
  source?: string | null;
  embedding?: "embedded" | "missing" | null;
  sort?: string;
};

/** Query params for the admin books table, straight from the URL. */
const booksQueryToParams = (query: BooksQuery): URLSearchParams => {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  if (query.query?.trim()) params.set("q", query.query.trim());
  if (query.source) params.set("source", query.source);
  if (query.embedding) params.set("embedding", query.embedding);
  if (query.sort) params.set("sort", query.sort);
  return params;
};

// sourceTags is a free-form Json column, so only an array of strings is
// displayable; anything else degrades to "no tags" rather than rendering
// "[object Object]".
const normalizeSourceTags = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === "string") : [];

export const getBooks = cache(async (query: BooksQuery = {}): Promise<GetBooksResult> => {
  await requireUser([ROLES.ADMIN]);

  const params = booksQueryToParams(query);

  const result = await fetchResult<BooksResponseBody>(
    `${API_BASE_URL}/v1/admin/books?${params.toString()}`,
    "books",
  );
  if (!result.ok) return result;
  const body = result.data;
  return {
    ok: true,
    books: (body.books ?? []).map((book) => ({
      ...book,
      sourceTags: normalizeSourceTags(book.sourceTags),
    })),
    total: body.pagination?.total ?? body.books?.length ?? 0,
    page: body.pagination?.page ?? 1,
    pageSize: body.pagination?.pageSize ?? 20,
  };
});
