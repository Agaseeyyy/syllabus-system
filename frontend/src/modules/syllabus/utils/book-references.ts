import type { BookSearchResult } from "@/modules/syllabus/data/search-books";

/**
 * Formats a BookSearchResult into a compact reference string.
 */
export function formatBookReference(book: BookSearchResult): string {
  const parts: string[] = [book.title];
  if (book.authors.length > 0) {
    parts.push(`· ${book.authors.join(", ")}`);
  }
  const meta: string[] = [];
  if (book.year !== null) meta.push(String(book.year));
  if (book.publisher !== null) meta.push(book.publisher);
  if (meta.length > 0) {
    parts.push(`(${meta.join(", ")})`);
  }
  if (book.isbn13 !== null) parts.push(`ISBN-13: ${book.isbn13}`);
  return parts.join(" ");
}
