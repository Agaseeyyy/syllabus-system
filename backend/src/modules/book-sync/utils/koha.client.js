const { getNextUserAgent } = require("./rotating-ua");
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
    const timeout = setTimeout(() => controller.abort(), 100000);
    try {
      const res = await fetch(url, { ...opts, signal: controller.signal, ...(dispatcher ? { dispatcher } : {}) });
      clearTimeout(timeout);
      if ([429,500,502,503].includes(res.status) && attempt < retries) {
        const delay = attempt * 1200;
        console.warn(`[koha] retry ${attempt}/${retries} for ${url.slice(0,60)} -> ${res.status}, backoff ${delay}ms`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timeout);
      const msg = err?.message || "";
      const isRetryable = /ECONNRESET|fetch failed|aborted|timeout/i.test(msg);
      if (isRetryable && attempt < retries) {
        const delay = attempt * 1200;
        console.warn(`[koha] retry ${attempt}/${retries} for ${url.slice(0,60)} -> ${msg.slice(0,40)}, backoff ${delay}ms`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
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

function createKohaSource({ baseUrl, userAgent } = {}) {
  const base = (baseUrl || "https://library.cspc.edu.ph").replace(/\/$/, "");
  const getUa = () => userAgent || getNextUserAgent();

  async function getBiblioMarc(biblioId) {
    if (!biblioId) return null;
    const url = `${base}${KOHA_PUBLIC_BIBLIO_PATH}/${encodeURIComponent(biblioId)}`;
    const opacDetailUrl = `${base}${KOHA_DETAIL_PATH}?biblionumber=${encodeURIComponent(biblioId)}`;

    try {
            const response = await fetchWithRetry(url, {
        headers: {
          "User-Agent": getUa(),
          Accept: "application/marc-in-json",
        },
      });

      if (!response.ok) {
        return null;
      }

      const marc = await response.json();
      let title = null;
      let subtitle = null;
      const authors = [];
      const subjects = [];
      const toc = [];
      const summaries = [];
      const notes = [];
      let isbn10 = null;
      let isbn13 = null;
      let publishYear = null;
      let publisher = null;

      let edition = null;
      let publicationPlace = null;

      for (const field of marc.fields || []) {
        for (const [tag, val] of Object.entries(field)) {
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
            title = (sub.a || "").replace(/\s*\/$/, "").trim();
            if (sub.b) subtitle = sub.b.replace(/\s*\/$/, "").trim();
          } else if (tag === "250" && sub.a) {
            edition = sub.a.replace(/[.,;:]+$/, "").trim();
          } else if (tag === "100" && sub.a) {
            const name = sub.a.replace(/[.,;:]+$/, "").trim();
            if (name) authors.push({ name, openLibraryKey: null });
          } else if (tag === "700" && sub.a) {
            const name = sub.a.replace(/[.,;:]+$/, "").trim();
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
            if (sub.c && !publishYear) {
              const yrMatch = sub.c.match(/\b(19\d\d|20\d\d)\b/);
              if (yrMatch) publishYear = parseInt(yrMatch[1], 10);
            }
          }
        }
      }

      const descriptionBlocks = [];
      if (summaries.length > 0) descriptionBlocks.push(summaries.join("\n\n"));
      if (toc.length > 0) descriptionBlocks.push(`Table of Contents:\n${toc.join("\n")}`);
      if (subjects.length > 0) descriptionBlocks.push(`Subjects: ${subjects.join(", ")}`);
      if (notes.length > 0) descriptionBlocks.push(notes.join("\n"));

      const description = descriptionBlocks.length > 0 ? descriptionBlocks.join("\n\n") : null;

      return {
        title,
        subtitle,
        description,
        authors,
        isbn10,
        isbn13,
        publishYear,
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
          const response = await fetchWithRetry(url, {
      headers: {
        "User-Agent": getUa(),
        "x-koha-embed": "biblio,+strings",
      },
    });

    if (!response.ok) {
      throw new Error(`Koha items API returned ${response.status}`);
    }

    const totalCount = parseInt(response.headers.get("X-Total-Count") || "0", 10);
    const items = await response.json();

    const books = items.map((item) => {
      const b = item.biblio || {};
      const { isbn10, isbn13 } = parseIsbn(b.isbn);
      const authors = parseAuthors(b.author);
      const title = (b.title || "").replace(/\s*\/$/, "").trim();
      const publishYear = b.copyright_date || (b.publication_year ? parseInt(b.publication_year, 10) : null);
      const opacUrl = `${base}${KOHA_DETAIL_PATH}?biblionumber=${item.biblio_id}`;

      return {
        title,
        subtitle: b.subtitle || null,
        description: b.notes || null,
        authors,
        isbn10,
        isbn13,
        publishYear: Number.isInteger(publishYear) ? publishYear : null,
        publisher: b.publisher ? b.publisher.replace(/[.,;:]+$/, "").trim() : null,
        language: null,
        coverUrl: null,
        openLibraryKey: null,
        sourceTags: ["CSPC_LIBRARY"],
        sourceUrls: [opacUrl],
        rawData: {
          biblioId: item.biblio_id,
          itemId: item.item_id,
          itemTypeId: item.item_type_id,
          itemTypeName: item._strings?.item_type_id?.str || item.item_type_id,
          callnumber: item.callnumber,
          barcode: item.external_id,
          edition: b.edition_statement ? b.edition_statement.replace(/[.,;:]+$/, "").trim() : null,
          publicationPlace: b.publication_place ? b.publication_place.replace(/[.,;:]+$/, "").trim() : null,
          location: item._strings?.location?.str || item.location,
          library: item._strings?.holding_library_id?.str || item.holding_library_id,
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

module.exports = { createKohaSource };
