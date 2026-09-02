import type { BookSearchResult } from "@/modules/syllabus/data/search-books";

export type CitationStyle = "apa" | "acm" | "ieee";

export const CITATION_STYLE_LABELS: Record<
  CitationStyle,
  { label: string; short: string; description: string }
> = {
  apa: {
    label: "APA 7th Edition",
    short: "APA 7th",
    description: "Author, A. A. (Year). Title. Publisher.",
  },
  acm: {
    label: "ACM Format",
    short: "ACM",
    description: "[1] Author. Year. Title. Publisher.",
  },
  ieee: {
    label: "IEEE Format",
    short: "IEEE",
    description: "[1] A. Author, Title. Publisher, Year.",
  },
};

function formatAuthors(authors: string[], style: CitationStyle): string {
  if (!authors || authors.length === 0) return "Anonymous";

  if (style === "apa") {
    const formatted = authors.map((a) => {
      const parts = a.trim().split(/\s+/);
      if (parts.length === 1) return parts[0];
      const last = parts[parts.length - 1];
      const initials = parts
        .slice(0, -1)
        .map((p) => `${p[0]?.toUpperCase()}.`)
        .join(" ");
      return `${last}, ${initials}`;
    });
    if (formatted.length === 1) return formatted[0];
    if (formatted.length === 2) return `${formatted[0]} & ${formatted[1]}`;
    return `${formatted.slice(0, -1).join(", ")}, & ${formatted[formatted.length - 1]}`;
  }

  if (style === "acm") {
    if (authors.length === 1) return authors[0];
    if (authors.length === 2) return `${authors[0]} and ${authors[1]}`;
    return `${authors.slice(0, -1).join(", ")}, and ${authors[authors.length - 1]}`;
  }

  if (style === "ieee") {
    const formatted = authors.map((a) => {
      const parts = a.trim().split(/\s+/);
      if (parts.length === 1) return parts[0];
      const last = parts[parts.length - 1];
      const initials = parts
        .slice(0, -1)
        .map((p) => `${p[0]?.toUpperCase()}.`)
        .join(" ");
      return `${initials} ${last}`;
    });
    if (formatted.length === 1) return formatted[0];
    if (formatted.length === 2) return `${formatted[0]} and ${formatted[1]}`;
    return `${formatted.slice(0, -1).join(", ")}, and ${formatted[formatted.length - 1]}`;
  }

  return authors.join(", ");
}

/**
 * Formats a BookSearchResult into a standardized bibliographic reference string.
 */
export function formatBookReference(
  book: BookSearchResult,
  style: CitationStyle = "apa",
  index?: number,
): string {
  const authorsStr = formatAuthors(book.authors, style);
  const yearStr = book.year !== null ? String(book.year) : "n.d.";
  const title = book.title?.trim() || "(Untitled)";
  const publisher = book.publisher?.trim();
  const isbn = book.isbn13 ? `ISBN: ${book.isbn13}` : null;
  const numIndex = typeof index === "number" && index > 0 ? `[${index}] ` : "";

  if (style === "acm") {
    const parts = [
      `${numIndex}${authorsStr}. ${yearStr}. ${title}.`,
      publisher ? `${publisher}.` : null,
      isbn,
    ].filter(Boolean);
    return parts.join(" ");
  }

  if (style === "ieee") {
    const parts = [
      `${numIndex}${authorsStr}, "${title},"`,
      publisher ? `${publisher},` : null,
      `${yearStr}.`,
      isbn,
    ].filter(Boolean);
    return parts.join(" ");
  }

  // Default: APA 7th Edition
  const parts = [
    `${authorsStr} (${yearStr}). ${title}.`,
    publisher ? `${publisher}.` : null,
    isbn,
  ].filter(Boolean);
  return parts.join(" ");
}

/**
 * Reformats raw reference list text / HTML into target citation style.
 */
export function reformatReferenceLines(
  rawText: string,
  targetStyle: CitationStyle,
): string {
  if (!rawText || !rawText.trim()) return rawText;

  // Split lines (clean html tags)
  const plain = rawText.replace(/<\/?[^>]+(>|$)/g, "\n");
  const rawLines = plain
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  let currentIdx = 1;
  const converted = rawLines.map((line) => {
    // Strip leading numbering or brackets e.g. "1. ", "[1] ", "1) "
    const cleanLine = line.replace(/^(\[\d+\]|\d+[\.\)])\s*/, "").trim();

    // Match APA pattern: Author (Year). Title. Publisher.
    const apaMatch = cleanLine.match(
      /^([^()]+)\s*\((\d{4}|n\.d\.)\)\.\s*([^.]+)\.\s*(.*)$/,
    );
    if (apaMatch) {
      const [, authors, year, title, rest] = apaMatch;
      const fakeBook: BookSearchResult = {
        title: title.trim(),
        authors: [authors.trim()],
        year: year !== "n.d." ? parseInt(year, 10) : null,
        publisher:
          rest
            .trim()
            .replace(/^ISBN:.*$/i, "")
            .replace(/\.$/, "")
            .trim() || null,
        isbn13: rest.match(/ISBN(?:-13)?:?\s*([\d-]+)/i)?.[1] ?? null,
      };
      return formatBookReference(fakeBook, targetStyle, currentIdx++);
    }

    // Match ACM pattern: Author. Year. Title. Publisher.
    const acmMatch = cleanLine.match(
      /^([^.]+)\.\s*(\d{4})\.\s*([^.]+)\.\s*(.*)$/,
    );
    if (acmMatch) {
      const [, authors, year, title, rest] = acmMatch;
      const fakeBook: BookSearchResult = {
        title: title.trim(),
        authors: [authors.trim()],
        year: parseInt(year, 10),
        publisher:
          rest
            .trim()
            .replace(/^ISBN:.*$/i, "")
            .replace(/\.$/, "")
            .trim() || null,
        isbn13: rest.match(/ISBN(?:-13)?:?\s*([\d-]+)/i)?.[1] ?? null,
      };
      return formatBookReference(fakeBook, targetStyle, currentIdx++);
    }

    if (targetStyle === "acm" || targetStyle === "ieee") {
      return `[${currentIdx++}] ${cleanLine}`;
    }
    return cleanLine;
  });

  return converted.join("\n");
}

/**
 * Checks if a section or field has semantic binding or keyword match for references.
 */
export function isReferenceSection(section: {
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

