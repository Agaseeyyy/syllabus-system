const cheerio = require("cheerio");

const DEFAULT_SELECTORS = {
  searchContainer: ".search-results .result-item",
  title: ".title",
  authors: ".author",
  isbn: ".isbn",
  year: ".year",
  link: "a",
};

function createOfficialLibrarySource({ baseUrl, userAgent, selectors }) {
  const cfg = { ...DEFAULT_SELECTORS, ...selectors };
  const ua = userAgent || "SyllabusSystem/1.0";

  async function fetchHtml(url) {
    const response = await fetch(url, {
      headers: {
        "User-Agent": ua,
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      throw new Error(`Official library ${response.status} for ${url}`);
    }

    return cheerio.load(await response.text());
  }

  async function searchBooks(query, limit = 10) {
    if (!baseUrl) return [];

    const searchUrl = `${baseUrl.replace(/\/$/, "")}/search?q=${encodeURIComponent(query)}${limit ? `&limit=${limit}` : ""}`;

    try {
      const $ = await fetchHtml(searchUrl.toString());
      const items = [];

      $(cfg.searchContainer).each((_i, el) => {
        if (items.length >= limit) return false;

        const $el = $(el);
        const title = cfg.title ? $el.find(cfg.title).text().trim() : null;
        if (!title) return;

        const authorText = cfg.authors ? $el.find(cfg.authors).text().trim() : null;
        const isbnText = cfg.isbn ? $el.find(cfg.isbn).text().trim() : null;
        const yearText = cfg.year ? $el.find(cfg.year).text().trim() : null;

        const link = cfg.link ? $el.find(cfg.link) : null;
        const href = link?.attr("href") || null;
        const fullUrl = href ? (href.startsWith("http") ? href : `${baseUrl.replace(/\/$/, "")}${href.startsWith("/") ? "" : "/"}${href}`) : null;

        items.push({
          title,
          authors: authorText ? [{ name: authorText, openLibraryKey: null }] : [],
          isbn10: isbnText?.length === 10 ? isbnText : null,
          isbn13: isbnText?.length === 13 ? isbnText : null,
          publishYear: yearText ? Number(yearText) : null,
          publisher: null,
          language: null,
          coverUrl: null,
          openLibraryKey: null,
          sourceTags: ["CSPC_LIBRARY"],
          sourceUrls: fullUrl ? [fullUrl] : [],
        });
      });

      return items;
    } catch (err) {
      console.warn(`[officialLibrary] searchBooks failed for "${query}":`, err.message);
      return [];
    }
  }

  async function getBook(id) {
    if (!baseUrl) return null;

    const detailUrl = `${baseUrl.replace(/\/$/, "")}/books/${encodeURIComponent(id)}`;

    try {
      const $ = await fetchHtml(detailUrl.toString());

      const title = cfg.title ? $(cfg.title).first().text().trim() : null;
      if (!title) return null;

      const authorText = cfg.authors ? $(cfg.authors).first().text().trim() : null;
      const isbnText = cfg.isbn ? $(cfg.isbn).first().text().trim() : null;
      const yearText = cfg.year ? $(cfg.year).first().text().trim() : null;

      return {
        title,
        subtitle: null,
        authors: authorText ? [{ name: authorText, openLibraryKey: null }] : [],
        isbn10: isbnText?.length === 10 ? isbnText : null,
        isbn13: isbnText?.length === 13 ? isbnText : null,
        publishYear: yearText ? Number(yearText) : null,
        publisher: null,
        language: null,
        coverUrl: null,
        openLibraryKey: null,
        sourceTags: ["CSPC_LIBRARY"],
        sourceUrls: [detailUrl.toString()],
      };
    } catch (err) {
      console.warn(`[officialLibrary] getBook failed for "${id}":`, err.message);
      return null;
    }
  }

  return { searchBooks, getBook };
}

module.exports = { createOfficialLibrarySource };
