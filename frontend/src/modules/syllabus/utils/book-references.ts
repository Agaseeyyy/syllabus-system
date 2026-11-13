import type { BookSearchResult } from "@/modules/syllabus/data/search-books";

/**
 * Stable identity for a catalog book, used to deduplicate the sources the
 * instructor adds to a draft. The catalog id is authoritative; older search
 * results without one fall back to ISBN, then title plus year.
 */
export function bookIdentity(book: BookSearchResult): string {
  return book.id?.trim() || book.isbn13?.trim() || `${book.title}|${book.year ?? ""}`;
}
