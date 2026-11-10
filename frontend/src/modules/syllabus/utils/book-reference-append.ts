import type { BookSearchResult } from "@/modules/syllabus/data/search-books";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";

import { bookIdentity, formatBookReference } from "./book-references";

/**
 * Appending catalog books to a references field.
 *
 * Section VI is not one shape. Depending on the template it is a rich-text
 * block (categorized headings plus `<li>` entries), a plain text list, or a
 * loop of structured rows. Each needs a different append, and none of them may
 * duplicate an entry that is already there — an instructor who selects the
 * same book twice should end up with one reference, not two.
 */

const ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPE_MAP[char] ?? char);
}

/** Strip tags to the plain text an identity check should compare against. */
function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Does the existing text already carry this book? */
function alreadyPresent(existing: string, citation: string, book: BookSearchResult): boolean {
  const haystack = plainText(existing).toLowerCase();
  if (!haystack) return false;
  const biblionumber = book.sourceUrls?.map((url) => /biblionumber=(\d+)/.exec(url)?.[1]).find(Boolean);
  if (biblionumber && existing.includes(`biblionumber=${biblionumber}`)) return true;
  const title = book.title?.trim().toLowerCase();
  const year = book.year !== null && book.year !== undefined ? String(book.year) : null;
  // Title plus year is the pair that identifies a specific catalog edition;
  // title alone would wrongly suppress a second edition of the same book.
  if (title && title.length > 4 && haystack.includes(title) && (!year || haystack.includes(year))) return true;
  return haystack.includes(citation.toLowerCase());
}

/** Books whose rendered citation is not already in the field. */
export function booksNotYetCited(
  existing: unknown,
  books: BookSearchResult[],
): BookSearchResult[] {
  const text = typeof existing === "string" ? existing : "";
  const seen = new Set<string>();
  return books.filter((book) => {
    const identity = bookIdentity(book);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return !alreadyPresent(text, formatBookReference(book).trim(), book);
  });
}

/**
 * Locate the references list to append into.
 *
 * A categorized references section is not one list: it can end with a
 * "Tools / Software" heading and its own `<ul>`. Appending into the LAST list
 * would bury the book under the wrong heading, and the backend verifier only
 * reads `<li>` entries under a References/Bibliography heading, so the book
 * would look added and never be seen.
 * @returns {{end: number, isReferences: boolean}} index just past the closing
 *   tag, and whether that list sits under a references heading
 */
function referenceList(html: string): { end: number; isReferences: boolean } | null {
  const headingOrList = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>|<(\/?)(?:ul|ol)\b[^>]*>/gi;
  let inReferences = !/<h[1-6]\b/i.test(html);
  let found: { end: number; isReferences: boolean } | null = null;
  let lastList: { end: number; isReferences: boolean } | null = null;
  let match: RegExpExecArray | null;
  while ((match = headingOrList.exec(html)) !== null) {
    if (match[1]) {
      inReferences = /references|bibliography/i.test(plainText(match[2] ?? ""));
      continue;
    }
    if (match[3] === "/") {
      // `end` marks where the new entries go, i.e. immediately BEFORE this
      // closing tag, so they land inside the list rather than after it.
      const entry = { end: match.index, isReferences: inReferences };
      lastList = entry;
      if (inReferences) found = entry;
    }
  }
  return found ?? lastList;
}

/**
 * Append citations to a rich-text or plain-text references field.
 * Returns the new value, whether it is HTML, and how many entries were added.
 */
export function appendBooksToTextField(
  current: string | undefined,
  books: BookSearchResult[],
  isRichText: boolean,
): { value: string; added: number } {
  const existing = current ?? "";
  const fresh = booksNotYetCited(existing, books);
  if (fresh.length === 0) return { value: existing, added: 0 };

  if (!isRichText) {
    const lines = fresh.map((book) => formatBookReference(book).trim());
    const value = existing.trim() ? `${existing.replace(/\s+$/, "")}\n${lines.join("\n")}` : lines.join("\n");
    return { value, added: fresh.length };
  }

  const items = fresh
    .map((book) => `<li>${escapeHtml(formatBookReference(book).trim())}</li>`)
    .join("");
  const list = referenceList(existing);
  if (list?.isReferences) {
    // Stay inside the reference list the instructor already has, at its end.
    return { value: `${existing.slice(0, list.end)}${items}${existing.slice(list.end)}`, added: fresh.length };
  }
  // No reference list to join: start a new one under its own heading, so the
  // entry is readable as a reference and visible to the backend verifier.
  return { value: `${existing}${existing.trim() ? "<h4>References</h4>" : ""}<ul>${items}</ul>`, added: fresh.length };
}

/**
 * Append citations as structured loop rows. Each new row fills the columns of
 * the references loop by matching a field to its role: a citation/entry column
 * takes the rendered line, and title/author/year columns take their values.
 */
export function appendBooksToRows(
  current: Record<string, string>[],
  books: BookSearchResult[],
  section: Extract<EditableSyllabusSection, { kind: "loop" }>,
): { value: Record<string, string>[]; added: number } {
  const rows = Array.isArray(current) ? current : [];
  const existingText = rows
    .map((row) => Object.values(row ?? {}).join(" "))
    .join("\n");
  const fresh = booksNotYetCited(existingText, books);
  if (fresh.length === 0) return { value: rows, added: 0 };

  const citationField = section.fields.find((field) =>
    /reference|citation|bibliograph|resource|reading|textbook|entry/i.test(
      `${field.name} ${field.label ?? ""} ${field.binding ?? ""}`,
    ),
  );
  const titleField = section.fields.find((field) => /title/i.test(`${field.name} ${field.label ?? ""}`));
  const authorField = section.fields.find((field) => /author/i.test(`${field.name} ${field.label ?? ""}`));
  const yearField = section.fields.find((field) => /year|date/i.test(`${field.name} ${field.label ?? ""}`));

  const added = fresh.map((book) => {
    const row: Record<string, string> = {};
    for (const field of section.fields) {
      if (field.name === titleField?.name) row[field.name] = book.title ?? "";
      else if (field.name === authorField?.name) row[field.name] = (book.authors ?? []).join(", ");
      else if (field.name === yearField?.name) row[field.name] = book.year != null ? String(book.year) : "";
      else if (field.name === citationField?.name) row[field.name] = formatBookReference(book).trim();
      else row[field.name] = "";
    }
    return row;
  });
  return { value: [...rows, ...added], added: fresh.length };
}

/** Whether a section is a loop that holds reference rows. */
export function isLoopReferencesSection(
  section: EditableSyllabusSection | undefined,
): section is Extract<EditableSyllabusSection, { kind: "loop" }> {
  return section?.kind === "loop";
}
