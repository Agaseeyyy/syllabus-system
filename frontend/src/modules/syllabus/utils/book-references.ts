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

export type ParsedAuthor = {
  lastName: string;
  given: string;
};

export type ParsedCitation = {
  title: string;
  authors: ParsedAuthor[] | string[];
  year: number | null;
  publisher?: string | null;
  isbn13?: string | null;
  url?: string | null;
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
    // "Last, F." form is only valid when what follows the comma is bare
    // initials ("Knuth, D. E."). Otherwise this is a given-style name that
    // merely contains a comma ("Cormen, Charles E. Leiserson" after a bad
    // upstream split) — treat the whole string as given-style instead.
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

/**
 * True when a comma-piece looks like bare initials following a "Last," —
 * e.g. "D. E." or "J. R. R." — which is what "Last, F." author lists emit.
 * Distinguishes genuine "Last, F." pairs from the "First M. Last, First M. Last"
 * given-name format (where the piece after a comma is a full name).
 */
function looksLikeInitialsPiece(piece: string): boolean {
  const trimmed = piece.trim().replace(/^and\s+/i, "").replace(/&\s*/, "");
  if (!trimmed) return false;
  // Initials piece: only short tokens, each either a single capital + optional
  // dot ("D.", "E.") or a hyphenated initial ("Jean-Marc" is NOT initials).
  const tokens = trimmed.split(/\s+/);
  if (tokens.length > 4) return false;
  return tokens.every((t) => /^[A-Z]\.?$/.test(t.replace(/\.$/, "") + (t.endsWith(".") ? "." : "")) || /^[A-Z]\.$/.test(t));
}

export function parseAuthors(
  raw: string | string[] | ParsedAuthor[],
): ParsedAuthor[] {
  if (Array.isArray(raw)) {
    const res: ParsedAuthor[] = [];
    for (const item of raw) {
      if (typeof item === "string") {
        res.push(...parseAuthors(item));
      } else if (item && typeof item === "object" && "lastName" in item) {
        res.push(item as ParsedAuthor);
      }
    }
    return res;
  }
  if (!raw || !raw.trim()) return [];
  const rawAuthors = raw.split(/\s+(?:&|and)\s+|,\s*(?:&|and)\s+/i);
  const result: ParsedAuthor[] = [];
  for (const piece of rawAuthors) {
    const commaParts = piece
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    // "Last, F., Last2, F2." pair mode: only when the piece after the first
    // comma looks like bare initials. Otherwise the commas separate full
    // given-style names ("First M. Last, First M. Last") and each comma part
    // is parsed individually.
    if (commaParts.length > 2 && looksLikeInitialsPiece(commaParts[1])) {
      for (let i = 0; i < commaParts.length; i += 2) {
        if (i + 1 < commaParts.length) {
          result.push({ lastName: commaParts[i], given: commaParts[i + 1] });
        } else {
          result.push(parseIndividualAuthor(commaParts[i]));
        }
      }
    } else if (commaParts.length > 1 && commaParts.every((p) => !looksLikeInitialsPiece(p))) {
      // Given-style names joined by commas: each comma part is one author
      // ("Thomas H. Cormen", "Charles E. Leiserson", ...). A single
      // "Rivest, R. L." pair does NOT enter this branch — every part must
      // be a full name, not bare initials.
      for (const part of commaParts) {
        result.push(parseIndividualAuthor(part));
      }
    } else {
      result.push(parseIndividualAuthor(piece));
    }
  }
  return result;
}

function formatAuthors(
  authorsInput: string[] | ParsedAuthor[],
  style: CitationStyle,
): string {
  const authors = parseAuthors(authorsInput);
  if (!authors.length) return "Anonymous";
  const formatted = authors.map((a) => {
    const inits = extractInitials(a.given);
    if (style === "apa" || style === "acm") {
      return inits ? `${a.lastName}, ${inits}` : a.lastName;
    }
    if (style === "ieee") {
      return inits ? `${inits} ${a.lastName}` : a.lastName;
    }
    return a.lastName;
  });

  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) {
    return style === "apa"
      ? `${formatted[0]} & ${formatted[1]}`
      : `${formatted[0]} and ${formatted[1]}`;
  }
  const allButLast = formatted.slice(0, -1).join(", ");
  const last = formatted[formatted.length - 1];
  return style === "apa"
    ? `${allButLast}, & ${last}`
    : `${allButLast}, and ${last}`;
}

/**
 * Formats a BookSearchResult or ParsedCitation into a standardized bibliographic reference string.
 */
export function formatBookReference(
  book: BookSearchResult | ParsedCitation,
  style: CitationStyle = "acm",
  index?: number,
): string {
  const authorsStr = formatAuthors(book.authors as string[], style);
  const yearStr =
    book.year !== null && book.year !== undefined ? String(book.year) : "n.d.";
  const title = book.title?.trim() || "(Untitled)";
  const publisher = book.publisher?.trim();
  const isbn = book.isbn13 ? `ISBN: ${book.isbn13}` : null;
  // Catalog URL (KOHA OPAC / DOI) — the verifiable link back to the shelf.
  // Emitted last in every style; styles differ in everything before it.
  const url = (book as ParsedCitation).url?.trim() || null;
  const numIndex = typeof index === "number" && index > 0 ? `[${index}] ` : "";

  if (style === "acm") {
    const parts = [
      `${numIndex}${ensureDot(authorsStr)} ${yearStr}. ${ensureDot(cleanTrailingPunctuation(title))}`,
      publisher ? ensureDot(cleanTrailingPunctuation(publisher)) : null,
      isbn,
      url,
    ].filter(Boolean);
    return parts.join(" ");
  }

  if (style === "ieee") {
    const parts = [
      `${numIndex}${cleanTrailingPunctuation(authorsStr)}, "${cleanTrailingPunctuation(title)},"`,
      publisher ? `${cleanTrailingPunctuation(publisher)},` : null,
      `${yearStr}.`,
      isbn,
      url ? `${url.replace(/\.$/, "")}.` : null,
    ].filter(Boolean);
    return parts.join(" ");
  }

  // Default: APA 7th Edition
  const parts = [
    `${ensureDot(authorsStr)} (${yearStr}). ${ensureDot(cleanTrailingPunctuation(title))}`,
    publisher ? ensureDot(cleanTrailingPunctuation(publisher)) : null,
    isbn,
    url,
  ].filter(Boolean);
  return parts.join(" ");
}

/**
 * Parses a citation string in APA, ACM, or IEEE format back into structured components.
 */
export function parseCitation(rawLine: string): ParsedCitation | null {
  // Strip leading index/bullet numbering e.g. "[1] ", "1. ", "1) "
  let line = rawLine.replace(/^(\[\d+\]|\d+[\.\)])\s*/, "").trim();
  if (!line) return null;

  // Extract a trailing catalog URL first: KOHA OPAC links and DOIs poison
  // every pattern's segment-splitting (periods inside the URL read as field
  // separators — measured: IEEE put the URL in the publisher slot and
  // swallowed the actual publisher into the title quotes).
  let url: string | null = null;
  const urlMatch = line.match(/\s((?:https?:\/\/|doi\.org\/)\S+)$/i);
  if (urlMatch) {
    url = urlMatch[1].replace(/[.,;]$/, "");
    line = line.slice(0, urlMatch.index).trim();
    line = cleanTrailingPunctuation(line);
  }

  // Extract optional ISBN
  let isbn13: string | null = null;
  const isbnMatch = line.match(/\bISBN(?:-13)?:?\s*([\d-]+[\dX]?)/i);
  if (isbnMatch) {
    isbn13 = isbnMatch[1].trim();
    line = line.replace(isbnMatch[0], "").trim();
    line = cleanTrailingPunctuation(line);
  }

  const withUrl = { url };

  // 1. Try APA: Authors (Year). Title. Publisher.
  const apaMatch = line.match(
    /^(.+?)\s*\(((?:19|20)\d{2}|n\.d\.)\)\.\s*(.+)$/i,
  );
  if (apaMatch) {
    const rawAuthors = apaMatch[1].trim();
    const yearStr = apaMatch[2].trim();
    const rest = apaMatch[3].trim();
    const year = yearStr !== "n.d." ? parseInt(yearStr, 10) : null;
    const segments = rest
      .split(/\.\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    let title = "";
    let publisher: string | null = null;
    if (segments.length === 1) {
      title = cleanTrailingPunctuation(segments[0]);
    } else {
      publisher = cleanTrailingPunctuation(segments[segments.length - 1]);
      title = cleanTrailingPunctuation(segments.slice(0, -1).join(". "));
    }
    return { authors: parseAuthors(rawAuthors), year, title, publisher, isbn13, ...withUrl };
  }

  // 2. Try IEEE with quotes: Authors, "Title," Publisher, Year.
  const ieeeQuotesMatch = line.match(/^(.+?),\s*["“]([^"”]+)["”][,.]?\s*(.+)$/);
  if (ieeeQuotesMatch) {
    const rawAuthors = ieeeQuotesMatch[1].trim();
    const title = cleanTrailingPunctuation(ieeeQuotesMatch[2]);
    const rest = ieeeQuotesMatch[3].trim().replace(/\.$/, "");
    const yearMatch = rest.match(/\b((?:19|20)\d{2})\b/);
    let year: number | null = null;
    let publisher: string | null = null;
    if (yearMatch) {
      year = parseInt(yearMatch[1], 10);
      const pubPart = rest
        .replace(yearMatch[0], "")
        .replace(/^[,\s]+|[,\s]+$/g, "");
      publisher = cleanTrailingPunctuation(pubPart) || null;
    } else {
      publisher = cleanTrailingPunctuation(rest) || null;
    }
    return { authors: parseAuthors(rawAuthors), year, title, publisher, isbn13, ...withUrl };
  }

  // 3. Try ACM: Authors. Year. Title. Publisher.
  const acmMatch = line.match(/^(.+?)(?:\.|\s)\s*((?:19|20)\d{2})\.\s*(.+)$/);
  if (acmMatch) {
    const rawAuthors = acmMatch[1].trim();
    const year = parseInt(acmMatch[2], 10);
    const rest = acmMatch[3].trim();
    const segments = rest
      .split(/\.\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    let title = "";
    let publisher: string | null = null;
    if (segments.length === 1) {
      title = cleanTrailingPunctuation(segments[0]);
    } else {
      publisher = cleanTrailingPunctuation(segments[segments.length - 1]);
      title = cleanTrailingPunctuation(segments.slice(0, -1).join(". "));
    }
    return { authors: parseAuthors(rawAuthors), year, title, publisher, isbn13, ...withUrl };
  }

  // 4. Try IEEE without quotes: Authors, Title, Publisher, Year.
  const ieeeNoQuotes = line.match(
    /^(.+?),\s*(.+?),\s*(.+?),\s*((?:19|20)\d{2})\.?$/,
  );
  if (ieeeNoQuotes) {
    return {
      authors: parseAuthors(ieeeNoQuotes[1]),
      title: cleanTrailingPunctuation(ieeeNoQuotes[2]),
      publisher: cleanTrailingPunctuation(ieeeNoQuotes[3]),
      year: parseInt(ieeeNoQuotes[4], 10),
      isbn13,
      ...withUrl,
    };
  }

  return null;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

/**
 * Reformats raw reference list text / HTML into target citation style.
 */
export function reformatReferenceLines(
  rawText: string,
  targetStyle: CitationStyle,
): string {
  if (!rawText || !rawText.trim()) return rawText;

  const isHtml = /<\/?[a-z][\s\S]*>/i.test(rawText);

  // Extract raw text lines from HTML tags or line breaks
  let rawLines: string[] = [];
  if (isHtml) {
    rawLines = rawText
      .split(/<\/(?:p|li|div)>\s*|<br\s*\/?>/i)
      .map((chunk) => decodeHtmlEntities(chunk.replace(/<[^>]+>/g, "")).trim())
      .filter(Boolean);
  } else {
    rawLines = rawText
      .split("\n")
      .map((l) => decodeHtmlEntities(l).trim())
      .filter(Boolean);
  }

  let currentIdx = 1;
  const converted = rawLines.map((line) => {
    const parsed = parseCitation(line);
    if (parsed) {
      return formatBookReference(parsed, targetStyle, currentIdx++);
    }

    // Fallback for non-citation text
    const cleanLine = line.replace(/^(\[\d+\]|\d+[\.\)])\s*/, "").trim();
    if (targetStyle === "acm" || targetStyle === "ieee") {
      return `[${currentIdx++}] ${cleanLine}`;
    }
    return cleanLine;
  });

  if (isHtml) {
    return converted.map((l) => `<p>${l}</p>`).join("");
  }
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

