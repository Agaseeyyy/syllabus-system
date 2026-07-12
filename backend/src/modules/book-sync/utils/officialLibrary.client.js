const cheerio = require("cheerio");

function createOfficialLibrarySource({ baseUrl, userAgent, selectors }) {
  const safeSelectors = selectors || {};

  async function searchBooks(query, limit = 10) {
    if (!baseUrl) return [];

    const searchUrl = new URL("/search", baseUrl);
    searchUrl.searchParams.set("q", query);
    if (limit) searchUrl.searchParams.set("limit", String(limit));

    const controller = new AbortController();
    const signal = controller.signal;

    try {
      const response = await fetch(searchUrl.toString(), {
        signal,
        headers: {
          "User-Agent": userAgentHeader,
          Accept: "text/html",
        },
      });

      if (!response.ok) {
        return [];
      }

      const html = await response.text();
      const $ = cheerio.load(html);

      const items = [];
      $(itemSelector).each((_i, el) => {
        const $el = $(el);

        const title = safeSelectors.title
          ? $el.find(safeSelectors.title).text().trim()
          : null;

        const authors = safeSelectors.authors
          ? $el.find(safeSelectors.authors).text().trim()
          : null;

        const isbn = safeSelectors.isbn
          ? $el.find(safeSelectors.isbn).text().trim()
          : null;

        const year = safeSelectors.year
          ? $el.find(safeSelectors.year).text().trim()
          : null;

        items.push({
          title,
          authors: authors ? [authors] : [],
          isbn,
          year: year ? Number(year) : null,
        });
      });

      return items;
    } catch {
      return [];
    }
  }

  async function getBook(id) {
    if (!baseUrl) return null;

    const detailUrl = new URL(`/books/${encodeURIComponent(id)}`, baseUrl);

    const controller = new AbortController();
    const signal = controller.signal;

    try {
      const response = await fetch(detailUrl.toString(), {
        signal,
        headers: {
          "User-Agent": userAgentHeader,
          Accept: "text/html",
        },
      });

      if (!response.ok) return null;

      const html = await response.text();
      const $ = cheerio.load(html);

      const title = safeSelectors.title
        ? $(safeSelectors.title).text().trim()
        : null;

      const authors = safeSelectors.authors
        ? $(safeSelectors.authors).text().trim()
        : null;

      const isbn = safeSelectors.isbn
        ? $(safeSelectors.isbn).text().trim()
        : null;

      const year = safeSelectors.year
        ? $(safeSelectors.year).text().trim()
        : null;

      return {
        title,
        authors: authors ? [authors] : [],
        isbn,
        year: year ? Number(year) : null,
      };
    } catch {
      return null;
    }
  }

  return { searchBooks, getBook };
}

module.exports = { createOfficialLibrarySource };
