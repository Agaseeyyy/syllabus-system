const cheerio = require("cheerio");

const KOHA_SEARCH_PATH = "/cgi-bin/koha/opac-search.pl";

function createKohaSource({ baseUrl, userAgent }) {
  const ua = userAgent || "SyllabusSystem/1.0 (academic research)";

  async function fetchHtml(url) {
    const response = await fetch(url, {
      headers: {
        "User-Agent": ua,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(60000),
      redirect: "follow",
    });

    if (!response.ok) {
      throw new Error(`Koha ${response.status} for ${url}`);
    }

    return cheerio.load(await response.text());
  }

  function parseAuthors(raw) {
  if (!raw) return [];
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

function parseIsbn(text) {
    if (!text) return { isbn10: null, isbn13: null };
    const cleaned = text.replace(/[^\dX]/gi, "");
    if (cleaned.length === 13) return { isbn13: cleaned, isbn10: null };
    if (cleaned.length === 10) return { isbn10: cleaned, isbn13: null };
    return { isbn10: null, isbn13: null };
  }

  async function searchBooks(query, limit = 10) {
    if (!baseUrl) return [];

    const url = `${baseUrl.replace(/\/$/, "")}${KOHA_SEARCH_PATH}?q=${encodeURIComponent(query)}&limit=${limit}`;

    try {
      const $ = await fetchHtml(url);
      const items = [];

      $(".title").each((_i, el) => {
        if (items.length >= limit) return false;

        const $title = $(el);
        const titleText = $title.text().trim();
        if (!titleText) return;

        const $result = $title.closest(".searchresults") || $title.closest("tr") || $title.parent();

        const authorText = $result.find(".author").text().trim() || null;
        const isbnText = $result.find(".isbn").text().trim() || null;
        const yearText = $result.find(".publicationyear").text().trim() || null;
        const publisherText = $result.find(".publishercode").text().trim() || null;

        const detailLink = $title.find("a").attr("href") || $title.attr("href") || null;
        const fullUrl = detailLink
          ? (detailLink.startsWith("http") ? detailLink : `${baseUrl.replace(/\/$/, "")}${detailLink.startsWith("/") ? "" : "/"}${detailLink}`)
          : null;

        const { isbn10, isbn13 } = parseIsbn(isbnText);

        items.push({
          title: titleText,
          subtitle: null,
          description: null,
          authors: parseAuthors(authorText),
          isbn10,
          isbn13,
          publishYear: yearText ? Number(yearText) || null : null,
          publisher: publisherText || null,
          language: null,
          coverUrl: null,
          openLibraryKey: null,
          sourceTags: ["CSPC_LIBRARY"],
          sourceUrls: fullUrl ? [fullUrl] : [],
        });
      });

      return items;
    } catch (err) {
      console.warn(`[koha] searchBooks failed for "${query}":`, err.message);
      return [];
    }
  }

  async function getBook(id) {
    if (!baseUrl) return null;

    const url = `${baseUrl.replace(/\/$/, "")}/cgi-bin/koha/opac-detail.pl?biblionumber=${encodeURIComponent(id)}`;

    try {
      const $ = await fetchHtml(url);

      const title = $(".title").first().text().trim() || null;
      if (!title) return null;

      const authorText = $(".author").first().text().trim() || null;
      const isbnText = $(".isbn").first().text().trim() || null;
      const yearText = $(".publicationyear").first().text().trim() || null;
      const publisherText = $(".publishercode").first().text().trim() || null;
      const description = [
        $(".results_summary.description").text().trim(),
        $(".contentblock").text().trim(),
        $(".marcnote").map((_, el) => $(el).text().trim()).get().join("\n"),
      ].filter(Boolean).join("\n\n") || null;

      const { isbn10, isbn13 } = parseIsbn(isbnText);

      return {
        title,
        subtitle: null,
        description,
        authors: parseAuthors(authorText),
        isbn10,
        isbn13,
        publishYear: yearText ? Number(yearText) || null : null,
        publisher: publisherText || null,
        language: null,
        coverUrl: null,
        openLibraryKey: null,
        sourceTags: ["CSPC_LIBRARY"],
        sourceUrls: [url],
      };
    } catch (err) {
      console.warn(`[koha] getBook failed for "${id}":`, err.message);
      return null;
    }
  }

  return { searchBooks, getBook };
}

module.exports = { createKohaSource };
