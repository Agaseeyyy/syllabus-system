import type { BookSearchResult } from "@/modules/syllabus/data/search-books";

type ParsedAuthor = {
  lastName: string;
  given: string;
};

function ensureDot(s: string): string {
  return s ? s.trim().replace(/\.*$/, ".") : "";
}

function cleanTrailingPunctuation(s: string): string {
  return s ? s.trim().replace(/[\s,;.]+$/, "") : "";
}

function parseIndividualAuthor(str: string): ParsedAuthor {
  const trimmed = str.trim();
  if (trimmed.includes(",")) {
    const [last, ...rest] = trimmed.split(",");
    const given = rest.join(",").trim();
    if (looksLikeInitialsPiece(given)) {
      return { lastName: last.trim(), given };
    }
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return { lastName: parts[0], given: "" };
  return {
    lastName: parts[parts.length - 1],
    given: parts.slice(0, -1).join(" "),
  };
}

function extractInitials(given: string): string {
  if (!given) return "";
  const parts = given
    .replace(/\./g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return parts.map((p) => `${p[0]?.toUpperCase()}.`).join(" ");
}

function looksLikeInitialsPiece(piece: string): boolean {
  const trimmed = piece.trim().replace(/^and\s+/i, "").replace(/&\s*/, "");
  if (!trimmed) return false;
  const tokens = trimmed.split(/\s+/);
  if (tokens.length > 4) return false;
  return tokens.every(
    (t) =>
      /^[A-Z]\.?$/.test(t.replace(/\.$/, "") + (t.endsWith(".") ? "." : "")) ||
      /^[A-Z]\.$/.test(t),
  );
}

function parseAuthors(raw: string | string[]): ParsedAuthor[] {
  if (Array.isArray(raw)) {
    const res: ParsedAuthor[] = [];
    for (const item of raw) {
      if (typeof item === "string") {
        res.push(...parseAuthors(item));
      }
    }
    return res;
  }

  if (typeof raw !== "string" || !raw.trim()) return [];

  const cleaned = raw.trim().replace(/;\s*$/, "");
  if (cleaned.includes(";")) {
    return cleaned
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(parseIndividualAuthor);
  }

  const andSeparated = cleaned.split(/\s+and\s+|\s+&\s+/i);
  if (andSeparated.length > 1) {
    return andSeparated
      .map((s) => s.trim())
      .filter(Boolean)
      .map(parseIndividualAuthor);
  }

  const commaCount = (cleaned.match(/,/g) || []).length;
  if (commaCount > 1) {
    const pieces = cleaned
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const hasInitialsPiece = pieces.slice(1).some(looksLikeInitialsPiece);
    if (!hasInitialsPiece) {
      return pieces.map(parseIndividualAuthor);
    }
  }

  const individual = parseIndividualAuthor(cleaned);
  return individual.lastName ? [individual] : [];
}

function formatAuthors(authorsInput: string[]): string {
  const authors = parseAuthors(authorsInput);
  if (!authors.length) return "Anonymous";
  const formatted = authors.map((a) => {
    const inits = extractInitials(a.given);
    return inits ? `${a.lastName}, ${inits}` : a.lastName;
  });

  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) return `${formatted[0]} and ${formatted[1]}`;
  const allButLast = formatted.slice(0, -1).join(", ");
  const last = formatted[formatted.length - 1];
  return `${allButLast}, and ${last}`;
}

/**
 * Formats a BookSearchResult into a standardized bibliographic reference string.
 *
 * A catalog result carries a `citation` rendered by the backend from the same
 * canonical form the AI reference pipeline writes; prefer it so hand-added and
 * generated references are indistinguishable. The local formatter remains as a
 * fallback for results that predate the field.
 */
export function formatBookReference(
  book: BookSearchResult,
  index?: number,
): string {
  const numIndex = typeof index === "number" && index > 0 ? `[${index}] ` : "";
  const canonical = book.citation?.trim();
  if (canonical) return `${numIndex}${canonical}`;

  const authorsStr = formatAuthors(book.authors || []);
  const yearStr =
    book.year !== null && book.year !== undefined ? String(book.year) : "n.d.";
  const title = book.title?.trim() || "(Untitled)";
  const publisher = book.publisher?.trim();
  const isbn = book.isbn13 ? `ISBN: ${book.isbn13}` : null;

  const parts = [
    `${numIndex}${ensureDot(authorsStr)} ${yearStr}. ${ensureDot(cleanTrailingPunctuation(title))}`,
    publisher ? ensureDot(cleanTrailingPunctuation(publisher)) : null,
    isbn,
  ].filter(Boolean);
  return parts.join(" ");
}

/** Stable identity for deduplicating a book inside a reference list. */
export function bookIdentity(book: BookSearchResult): string {
  return book.id?.trim() || book.isbn13?.trim() || `${book.title}|${book.year ?? ""}`;
}


/**
 * Checks if a section or field has semantic binding or keyword match for references.
 */
function isReferenceSection(section: {
  id?: string;
  name?: string;
  label?: string;
  binding?: string;
}): boolean {
  if (section.binding === "references") return true;
  const combined = `${section.binding ?? ""} ${section.id ?? ""} ${section.name ?? ""} ${section.label ?? ""}`;
  return /reference|resource|reading|textbook|bibliography/i.test(combined);
}

/**
 * Dynamically resolves the target reference field name in syllabus contents.
 */
export function resolveReferenceFieldKey(
  contents: Record<string, unknown>,
  sections?: Array<{ id: string; label?: string; binding?: string }>,
  activeSectionId?: string,
): string {
  // 1. If active section is explicitly a reference section, target it
  if (activeSectionId) {
    const activeSec = sections?.find((s) => s.id === activeSectionId);
    if (activeSec && isReferenceSection(activeSec)) {
      return activeSec.id;
    }
  }

  // 2. Look for any section with binding === "references"
  const boundSection = sections?.find((s) => s.binding === "references");
  if (boundSection) return boundSection.id;

  // 3. Look for any section matching reference semantics
  const semanticSection = sections?.find((s) => isReferenceSection(s));
  if (semanticSection) return semanticSection.id;

  // 4. Look in existing contents keys
  const contentKeys = Object.keys(contents);
  const matchingContentKey = contentKeys.find((k) =>
    /reference|resource|reading|textbook|bibliography/i.test(k),
  );
  if (matchingContentKey) return matchingContentKey;

  // 5. Default fallback
  return "references";
}
