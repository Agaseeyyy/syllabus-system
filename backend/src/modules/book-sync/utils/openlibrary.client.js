const {
  OPEN_LIBRARY_BASE_URL,
  DEFAULT_OPEN_LIBRARY_USER_AGENT,
  DEFAULT_OPEN_LIBRARY_LIMIT,
  OPEN_LIBRARY_MAX_RETRIES,
  BACKOFF_BASE_MS,
  BACKOFF_MAX_MS,
  BACKOFF_JITTER,
} = require("./constants");

function buildUserAgent() {
  return (
    process.env.OPEN_LIBRARY_USER_AGENT ||
    DEFAULT_OPEN_LIBRARY_USER_AGENT
  );
}

function backoffDelay(
  attempt,
  baseMs = BACKOFF_BASE_MS,
  maxMs = BACKOFF_MAX_MS,
  jitter = BACKOFF_JITTER,
) {
  const exponential = baseMs * Math.pow(2, attempt);
  const jitterAmount = exponential * jitter * Math.random();
  const total = exponential + jitterAmount;
  return Math.min(total, maxMs);
}

async function olFetch(path, { retries = OPEN_LIBRARY_MAX_RETRIES, _fetchImpl } = {}) {
  const url = `${OPEN_LIBRARY_BASE_URL}${path}`;
  const userAgent = buildUserAgent();
  const fetchFn = _fetchImpl || globalThis.fetch;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const signal = controller.signal;

    try {
      const response = await fetchFn(url, {
        signal,
        headers: {
          "User-Agent": userAgent,
          Accept: "application/json",
        },
      });

      if (response.status === 404) {
        controller.abort();
        return null;
      }

      if (response.status === 429 || response.status >= 500) {
        if (attempt < retries) {
          const delay = backoffDelay(attempt);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        const body = await response.text().catch(() => "");
        const err = new Error(
          `OpenLibrary fetch failed: ${response.status} for ${path}`,
        );
        err.status = response.status;
        err.body = body;
        throw err;
      }

      if (response.ok) {
        return await response.json();
      }

      const body = await response.text().catch(() => "");
      const err = new Error(
        `OpenLibrary fetch unexpected status: ${response.status} for ${path}`,
      );
      err.status = response.status;
      err.body = body;
      throw err;
    } catch (err) {
      if (err.name === "AbortError") throw err;
      if (attempt === retries) throw err;
      const delay = backoffDelay(attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  return null;
}

async function searchOpenLibrary(query, { limit = DEFAULT_OPEN_LIBRARY_LIMIT, page = 1 } = {}) {
  const q = encodeURIComponent(query);
  const path = `/search.json?q=${q}&limit=${limit}&page=${page}`;
  const result = await olFetch(path);

  if (!result) {
    return { docs: [], numFound: 0 };
  }

  return {
    docs: result.docs || [],
    numFound: result.numFound || 0,
  };
}

async function fetchEdition(olid) {
  const normalized = olid.startsWith("/") ? olid : `/books/${olid}`;
  const path = `${normalized}.json`;
  return await olFetch(path);
}

async function fetchAuthor(authorKey) {
  const normalized = authorKey.startsWith("/") ? authorKey : `/authors/${authorKey}`;
  const path = `${normalized}.json`;
  return await olFetch(path);
}

function mapOpenLibrary(doc, edition = null) {
  const isbn10 = doc.isbn?.find((i) => i && i.length === 10) || null;
  const isbn13 = doc.isbn?.find((i) => i && i.length === 13) || null;

  let coverUrl = null;
  if (doc.cover_i) {
    coverUrl = `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`;
  }

  let description = null;
  const rawDesc = doc.first_sentence?.[0] || null;
  if (rawDesc) {
    description = typeof rawDesc === "object" ? rawDesc.value || null : rawDesc;
  }
  if (!description && edition) {
    const rawEdition = edition.description || edition.first_sentence || null;
    if (rawEdition) {
      description = typeof rawEdition === "object" ? rawEdition.value || null : rawEdition;
    }
  }

  return {
    title: doc.title || null,
    subtitle: doc.subtitle || null,
    description,
    isbn10,
    isbn13,
    publishYear: doc.first_publish_year || doc.publish_year?.[0] || null,
    publisher: doc.publisher?.[0] || null,
    language: doc.language?.[0] || "en",
    coverUrl,
    openLibraryKey: doc.key || null,
    authors: (doc.author_name || []).map((name) => ({
      name,
      openLibraryKey: null,
    })),
  };
}

module.exports = {
  searchOpenLibrary,
  fetchEdition,
  fetchAuthor,
  mapOpenLibrary,
  olFetch,
  backoffDelay,
};
