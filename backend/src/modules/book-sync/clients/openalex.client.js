const { OPENALEX_BASE_URL, MIN_REQUEST_INTERVAL_MS } = require("../utils/constants");
const { getNextUserAgent } = require("./rotating-ua");
const POLITE_EMAIL = process.env.OPENALEX_CONTACT_EMAIL || null;
const API_KEY = process.env.OPENALEX_API_KEY || null;
let lastRequestTime = 0;

function buildHeaders() {
  return {
    Accept: "application/json",
    "User-Agent": getNextUserAgent(),
  };
}

async function olFetch(path, { retries = 5 } = {}) {
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < MIN_REQUEST_INTERVAL_MS) {
    await new Promise((r) => setTimeout(r, MIN_REQUEST_INTERVAL_MS - elapsed));
  }
  lastRequestTime = Date.now();

  const url = `${OPENALEX_BASE_URL}${path}`;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const response = await fetch(url, {
      headers: buildHeaders(),
      signal: AbortSignal.timeout(20000),
    });

    if (response.status === 429) {
      const delay = 3000 * Math.pow(2, attempt);
      console.warn(`[openalex] Rate limited (429), retrying in ${delay}ms...`);
      await new Promise((r) => setTimeout(r, delay));
      continue;
    }

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      const err = new Error(
        `OpenAlex fetch failed: ${response.status} for ${path}`,
      );
      err.status = response.status;
      err.body = body;
      throw err;
    }

    return response.json();
  }

  throw new Error(`OpenAlex fetch failed after ${retries} retries for ${path}`);
}

function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== "object") return null;

  const wordPositions = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    for (const pos of positions) {
      wordPositions.push({ word, pos });
    }
  }

  wordPositions.sort((a, b) => a.pos - b.pos);
  const abstract = wordPositions.map((wp) => wp.word).join(" ");
  return abstract || null;
}

function mapOpenAlexWork(work) {
  const authors = (work.authorships || []).map((a) => ({
    name: a.author?.display_name || a.raw_author_name || null,
    openLibraryKey: null,
  })).filter((a) => a.name);

  const description = reconstructAbstract(work.abstract_inverted_index);

  const oa = work.open_access || {};
  const loc = work.primary_location || {};
  let pdfUrl = null;
  let landingUrl;
  if (oa.is_oa) {
    pdfUrl = loc.pdf_url || oa.oa_url || null;
  }
  landingUrl = loc.landing_page_url || null;

  const sourceUrls = [];
  if (pdfUrl) {
    sourceUrls.push(pdfUrl);
  }
  if (landingUrl) {
    sourceUrls.push(landingUrl);
  }
  if (oa.oa_url && oa.oa_url !== pdfUrl && oa.oa_url !== landingUrl) {
    sourceUrls.push(oa.oa_url);
  }

  let isbn10 = null;
  let isbn13 = null;
  if (work.ids?.isbn) {
    for (const isbn of work.ids.isbn) {
      if (isbn && isbn.length === 10) isbn10 = isbn;
      if (isbn && isbn.length === 13) isbn13 = isbn;
    }
  }

  let publisher = null;
  if (loc.source?.display_name) {
    publisher = loc.source.display_name;
  }

  return {
    title: work.display_name || work.title || null,
    subtitle: null,
    description,
    isbn10,
    isbn13,
    publishYear: work.publication_year || null,
    publisher,
    language: work.language || "en",
    coverUrl: null,
    openLibraryKey: work.id || null,
    authors,
    sourceUrls,
    rawData: {
      openAlexId: work.id,
      doi: work.doi,
      isOa: oa.is_oa,
      oaUrl: oa.oa_url,
      type: work.type,
      citedByCount: work.cited_by_count,
    },
  };
}

async function searchOpenAlex(query, { limit = 10, publicationYear = null } = {}) {
  const searchParams = new URLSearchParams();
  searchParams.set("search", query);
  searchParams.set("per_page", String(Math.min(limit, 100)));
  searchParams.set("select", "id,display_name,title,publication_year,authorships,primary_location,abstract_inverted_index,open_access,ids,language,type,cited_by_count");

  const filters = ["type:book"];
  if (publicationYear) {
    filters.push(`publication_year:${publicationYear}`);
  }
  if (filters.length > 0) {
    searchParams.set("filter", filters.join(","));
  }

  if (API_KEY) {
    searchParams.set("api_key", API_KEY);
  }

  // Polite pool: faster, prioritized responses for identified callers.
  if (POLITE_EMAIL) {
    searchParams.set("mailto", POLITE_EMAIL);
  }

  const path = `/works?${searchParams.toString()}`;
  const data = await olFetch(path);

  return {
    works: (data.results || []).map(mapOpenAlexWork),
    total: data.meta?.count || 0,
  };
}

module.exports = {
  searchOpenAlex,
  mapOpenAlexWork,
  reconstructAbstract,
  olFetch,
};
