const { getNextUserAgent } = require("./rotating-ua");
const {
  cleanAuthorName,
  cleanTitlePart,
  normalizeDescription,
} = require("../utils/book-sync.utils");
let _dispatcher = null;
function getDispatcher() {
  if (_dispatcher) return _dispatcher;
  try {
    const { Agent } = require("undici");
    _dispatcher = new Agent({ keepAliveTimeout: 30000, keepAliveMaxTimeout: 60000 });
  } catch (_) {}
  return _dispatcher;
}
async function fetchWithRetry(url, opts, retries=6) {
  for (let attempt=1; attempt<=retries; attempt++) {
    // pacing 60-150ms
    await new Promise(r => setTimeout(r, 60 + Math.random()*90));
    const dispatcher = getDispatcher();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000);
    try {
      const res = await fetch(url, { ...opts, signal: controller.signal, ...(dispatcher ? { dispatcher } : {}) });
      if ([429,500,502,503].includes(res.status) && attempt < retries) {
        clearTimeout(timeout);
        const delay = attempt * 1200;
        console.warn(`[koha] retry ${attempt}/${retries} for ${url.slice(0,60)} -> ${res.status}, backoff ${delay}ms`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      if (!res.ok) return { response: res, data: null };
      const data = await res.json();
      return { response: res, data };
    } catch (err) {
      const msg = err?.message || "";
      const isRetryable = /ECONNRESET|fetch failed|aborted|timeout/i.test(msg);
      if (isRetryable && attempt < retries) {
        clearTimeout(timeout);
        const delay = attempt * 1200;
        console.warn(`[koha] retry ${attempt}/${retries} for ${url.slice(0,60)} -> ${msg.slice(0,40)}, backoff ${delay}ms`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }
}

const KOHA_PUBLIC_ITEMS_PATH = "/api/v1/public/items";
const KOHA_PUBLIC_BIBLIO_PATH = "/api/v1/public/biblios";
const KOHA_DETAIL_PATH = "/cgi-bin/koha/opac-detail.pl";

function parseIsbn(text) {
  if (!text) return { isbn10: null, isbn13: null };
  const cleaned = text.replace(/[^\dX]/gi, "");
  if (cleaned.length === 13) return { isbn13: cleaned, isbn10: null };
  if (cleaned.length === 10) return { isbn10: cleaned, isbn13: null };
  return { isbn10: null, isbn13: null };
}

function parseAuthors(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      let name = line
        .replace(/\[.*?\]/g, "")
        .replace(/\(.*?\)/g, "")
        .trim();
      const suffixes = [", author.", ", editor.", ", translator.", ", illustrator."];
      for (const s of suffixes) {
        if (name.endsWith(s)) {
          name = name.slice(0, -s.length).trim();
          break;
        }
      }
      name = name.replace(/[.,;:]+$/, "").trim();
      return name ? { name, openLibraryKey: null } : null;
    })
    .filter(Boolean);
}

function parseKohaYear(value) {
  if (Number.isInteger(value)) return value >= 1000 && value <= 9999 ? value : null;
  if (typeof value !== "string") return null;
  if (/(?:^|\D)\d{4}\s*[-/]\s*\d{2,4}(?!\d)/.test(value)) return null;

  const years = [...value.matchAll(/(?:^|\D)(\d{4})(?!\d)/g)].map((match) => Number(match[1]));
  const uniqueYears = [...new Set(years)];
  return uniqueYears.length === 1 ? uniqueYears[0] : null;
}

function parseKohaCallnumberYear(value) {
  if (typeof value !== "string") return null;
  const match = value.match(/(?:^|\s)((?:19|20)\d{2})\s*$/);
  return match ? Number(match[1]) : null;
}

function parseMarc008Date(value) {
  if (typeof value !== "string" || value.length < 15) return null;
  const dateType = value[6];
  const date1 = parseKohaYear(value.slice(7, 11));
  const date2 = parseKohaYear(value.slice(11, 15));

  if (["c", "e", "p", "r", "s"].includes(dateType) && date1) {
    return { year: date1, source: "publication" };
  }
  if (dateType === "d") {
    // A ceased serial's Date 2 is its final publication year; 9999 is an open-ended sentinel.
    if (date2 && date2 !== 9999) return { year: date2, source: "publication" };
    if (date1) return { year: date1, source: "publication" };
  }
  if (dateType === "t") {
    if (date1) return { year: date1, source: "publication" };
    if (date2) return { year: date2, source: "copyright" };
  }
  if (dateType === "q" && date1 && date1 === date2) {
    return { year: date1, source: "publication" };
  }
  return null;
}

function createKohaSource({ baseUrl, userAgent } = {}) {
  const base = (baseUrl || "https://library.cspc.edu.ph").replace(/\/$/, "");
  const getUa = () => userAgent || getNextUserAgent();

  async function getBiblioMarc(biblioId) {
    if (!biblioId) return null;
    // Normalise at the boundary: callers pass ids from item JSON (number), MARC
    // (string) and URL regexes (string). Stored rawData must not depend on which.
    biblioId = String(biblioId);
    const url = `${base}${KOHA_PUBLIC_BIBLIO_PATH}/${encodeURIComponent(biblioId)}`;
    const opacDetailUrl = `${base}${KOHA_DETAIL_PATH}?biblionumber=${encodeURIComponent(biblioId)}`;

    try {
      const { response, data: marc } = await fetchWithRetry(url, {
        headers: {
          "User-Agent": getUa(),
          Accept: "application/marc-in-json",
        },
      });

      if (!response.ok) {
        return null;
      }

      let title = null;
      let subtitle = null;
      const authors = [];
      const subjects = [];
      const toc = [];
      const summaries = [];
      const notes = [];
      let isbn10 = null;
      let isbn13 = null;
      let publicationYear = null;
      let imprintYear = null;
      let copyrightYear = null;
      let fixedFieldDate = null;
      let publisher = null;

      let edition = null;
      let publicationPlace = null;

      for (const field of marc.fields || []) {
        for (const [tag, val] of Object.entries(field)) {
          if (tag === "008") {
            fixedFieldDate ||= parseMarc008Date(val);
            continue;
          }
          if (!val || typeof val !== "object" || !Array.isArray(val.subfields)) continue;
          const sub = {};
          for (const s of val.subfields) {
            for (const [k, v] of Object.entries(s)) {
              if (sub[k]) {
                sub[k] = `${sub[k]}; ${v}`;
              } else {
                sub[k] = v;
              }
            }
          }

          if (tag === "245") {
            title = cleanTitlePart(sub.a);
            if (sub.b) subtitle = cleanTitlePart(sub.b);
          } else if (tag === "250" && sub.a) {
            edition = sub.a.replace(/[.,;:]+$/, "").trim();
          } else if (["100", "110", "111", "700", "710", "711"].includes(tag) && sub.a) {
            const name = cleanAuthorName(sub.a);
            if (name) authors.push({ name, openLibraryKey: null });
          } else if (tag === "650" && sub.a) {
            const subj = sub.a.replace(/[.,;:]+$/, "").trim();
            if (subj && !subjects.includes(subj)) subjects.push(subj);
          } else if (tag === "505" && sub.a) {
            toc.push(sub.a.trim());
          } else if (tag === "520" && sub.a) {
            summaries.push(sub.a.trim());
          } else if (tag.startsWith("5") && sub.a) {
            notes.push(sub.a.trim());
          } else if (tag === "020" && sub.a) {
            const parsed = parseIsbn(sub.a);
            if (parsed.isbn13 && !isbn13) isbn13 = parsed.isbn13;
            if (parsed.isbn10 && !isbn10) isbn10 = parsed.isbn10;
          } else if (tag === "260" || tag === "264") {
            if (sub.a && !publicationPlace) publicationPlace = sub.a.replace(/[.,;:]+$/, "").trim();
            if (sub.b && !publisher) publisher = sub.b.replace(/[.,;:]+$/, "").trim();
            if (sub.c && tag === "260" && !imprintYear) {
              imprintYear = parseKohaYear(sub.c);
            } else if (sub.c && tag === "264") {
              const year = parseKohaYear(sub.c);
              if (String(val.ind2) === "1" && !publicationYear) publicationYear = year;
              else if (String(val.ind2) === "4" && !copyrightYear) copyrightYear = year;
            }
          }
        }
      }

      const publishYearCandidate = publicationYear
        ? { year: publicationYear, source: "publication" }
        : imprintYear
          ? { year: imprintYear, source: "publication" }
          : fixedFieldDate || (copyrightYear ? { year: copyrightYear, source: "copyright" } : null);
      const publishYear = publishYearCandidate?.year ?? null;
      const publishYearSource = publishYearCandidate?.source ?? null;

      const descriptionBlocks = [];
      if (summaries.length > 0) descriptionBlocks.push(summaries.join("\n\n"));
      if (toc.length > 0) descriptionBlocks.push(`Table of Contents:\n${toc.join("\n")}`);
      if (subjects.length > 0) descriptionBlocks.push(`Subjects: ${subjects.join(", ")}`);
      if (notes.length > 0) descriptionBlocks.push(notes.join("\n"));

      const description = normalizeDescription(descriptionBlocks.join("\n\n"));

      return {
        title,
        subtitle,
        description,
        authors,
        isbn10,
        isbn13,
        publishYear,
        publishYearSource,
        publisher,
        language: null,
        coverUrl: null,
        openLibraryKey: null,
        sourceTags: ["CSPC_LIBRARY"],
        sourceUrls: [opacDetailUrl],
        rawData: {
          biblioId,
          edition,
          publicationPlace,
          kohaPublishYearSource: publishYearSource,
          subjects,
          tableOfContents: toc,
        },
      };
    } catch (err) {
      console.warn(`[koha] getBiblioMarc failed for "${biblioId}":`, err.message);
      return null;
    }
  }

  async function fetchCatalogBatch({ page = 1, perPage = 100, orderBy = "-item_id", itemTypeId = null } = {}) {
    const params = new URLSearchParams({
      _page: String(page),
      _per_page: String(perPage),
      _order_by: orderBy,
    });
    if (itemTypeId) {
      params.set("q", JSON.stringify({ item_type_id: itemTypeId }));
    }
    const url = `${base}${KOHA_PUBLIC_ITEMS_PATH}?${params.toString()}`;
    const { response, data: items } = await fetchWithRetry(url, {
      headers: {
        "User-Agent": getUa(),
        "x-koha-embed": "biblio,+strings",
      },
    });

    if (!response.ok) {
      throw new Error(`Koha items API returned ${response.status}`);
    }

    const totalCount = parseInt(response.headers.get("X-Total-Count") || "0", 10);
    const books = items.map((item) => {
      const b = item.biblio || {};
      const { isbn10, isbn13 } = parseIsbn(b.isbn);
      const authors = parseAuthors(b.author);
      const title = cleanTitlePart(b.title);
      const description = normalizeDescription(b.abstract) || normalizeDescription(b.notes) || null;
      const publicationYear = parseKohaYear(b.publication_year);
      const copyrightYear = parseKohaYear(b.copyright_date);
      const callnumberYear = parseKohaCallnumberYear(item.callnumber);
      const publishYear = publicationYear ?? copyrightYear ?? callnumberYear;
      const opacUrl = `${base}${KOHA_DETAIL_PATH}?biblionumber=${item.biblio_id}`;

      return {
        title,
        subtitle: cleanTitlePart(b.subtitle),
        description,
        authors,
        isbn10,
        isbn13,
        publishYear: Number.isInteger(publishYear) ? publishYear : null,
        publishYearSource: publicationYear != null
          ? "publication"
          : copyrightYear != null
            ? "copyright"
            : callnumberYear != null
              ? "item_callnumber"
              : null,
        publisher: b.publisher ? b.publisher.replace(/[.,;:]+$/, "").trim() : null,
        language: null,
        coverUrl: null,
        openLibraryKey: null,
        sourceTags: ["CSPC_LIBRARY"],
        sourceUrls: [opacUrl],
        rawData: {
          // Koha's JSON API returns biblio_id as an integer, while the MARC
          // path and the OPAC URL regex produce strings. Storing the text form
          // everywhere is what lets biblioId-based matching work at all —
          // Prisma JSON `equals` will not match a number against a string.
          biblioId: item.biblio_id != null ? String(item.biblio_id) : null,
          itemId: item.item_id,
          itemTypeId: item.item_type_id,
          itemTypeName: item._strings?.item_type_id?.str || item.item_type_id,
          callnumber: item.callnumber,
          barcode: item.external_id,
          edition: b.edition_statement ? b.edition_statement.replace(/[.,;:]+$/, "").trim() : null,
          publicationPlace: b.publication_place ? b.publication_place.replace(/[.,;:]+$/, "").trim() : null,
          location: item._strings?.location?.str || item.location,
          library: item._strings?.holding_library_id?.str || item.holding_library_id,
          kohaPublishYearSource: publicationYear != null
            ? "publication"
            : copyrightYear != null
              ? "copyright"
              : callnumberYear != null
                ? "item_callnumber"
                : null,
        },
      };
    });

    return { totalCount, books };
  }

  return {
    fetchCatalogBatch,
    getBiblioMarc,
    getBook: getBiblioMarc,
  };
}

module.exports = { createKohaSource, parseKohaCallnumberYear };
