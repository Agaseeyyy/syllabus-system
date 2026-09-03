const { OAPEN_BASE_URL } = require("../utils/constants");

async function oapenFetch(path, { timeout = 20000 } = {}) {
  const url = `${OAPEN_BASE_URL}${path}`;
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(timeout),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const err = new Error(`OAPEN fetch failed: ${response.status} for ${path}`);
    err.status = response.status;
    err.body = body;
    throw err;
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(`OAPEN returned non-JSON for ${path}`);
  }

  return response.json();
}

async function getItemsByCollection(collectionId, { limit = 25, offset = 0 } = {}) {
  const data = await oapenFetch(`/collections/${collectionId}/items?limit=${limit}&offset=${offset}`);
  return data || [];
}

async function findItemsBySubject(_subject, { limit = 25 } = {}) {
  const collections = await getCollections();
  const items = [];

  for (const col of collections) {
    if (items.length >= limit) break;
    try {
      const colItems = await getItemsByCollection(col.uuid, { limit: limit - items.length });
      items.push(...colItems);
    } catch (_) {}
  }

  return items.slice(0, limit);
}

async function getItemMetadata(itemId) {
  const data = await oapenFetch(`/items/${itemId}/metadata`);
  const meta = {};
  for (const field of data || []) {
    meta[field.key] = field.value;
  }
  return meta;
}

async function getItemBitstreams(itemId) {
  return oapenFetch(`/items/${itemId}/bitstreams`);
}

async function getCollections() {
  return oapenFetch("/collections");
}

async function getItemByHandle(handle) {
  const clean = String(handle || "").trim();
  return oapenFetch(`/handle/${clean}`);
}

function mapOapenMetadata(meta, bitstreams = []) {
  const title = meta["dc.title"] || null;
  if (!title) return null;

  const authors = [];
  if (meta["dc.contributor.author"]) {
    const names = Array.isArray(meta["dc.contributor.author"])
      ? meta["dc.contributor.author"]
      : [meta["dc.contributor.author"]];
    for (const name of names) {
      if (name) authors.push({ name, openLibraryKey: null });
    }
  }

  let description = meta["dc.description.abstract"] || meta["dc.description"] || null;

  let isbn10 = null;
  let isbn13 = null;
  const isbn = meta["dc.identifier.isbn"] || meta["oapen.identifier.isbn"];
  if (isbn) {
    if (isbn.length === 10) isbn10 = isbn;
    else if (isbn.length === 13) isbn13 = isbn;
  }

  const year = meta["dc.date.issued"];
  const publishYear = year ? parseInt(String(year).substring(0, 4), 10) : null;

  // Bitstream objects carry `uuid` (not `id`) and `mimeType`
  // ("application/pdf"); `format` is a display string like "Adobe PDF".
  const bitList = Array.isArray(bitstreams) ? bitstreams : [];
  const pdfBitstream =
    bitList.find(
      (b) =>
        b.bundleName === "ORIGINAL" &&
        (b.mimeType === "application/pdf" || b.name?.endsWith(".pdf")),
    ) ||
    bitList.find(
      (b) => b.mimeType === "application/pdf" || b.name?.endsWith(".pdf"),
    );
  let pdfUrl = null;
  const bitId = pdfBitstream?.uuid || pdfBitstream?.id || null;
  if (pdfBitstream && bitId) {
    pdfUrl = pdfBitstream.retrieveLink
      ? `https://library.oapen.org${pdfBitstream.retrieveLink}`
      : `https://library.oapen.org/rest/bitstreams/${bitId}/retrieve`;
  }

  const landingUri =
    typeof meta["dc.identifier.uri"] === "string"
      ? meta["dc.identifier.uri"]
      : null;

  return {
    title,
    subtitle: meta["dc.title.alternative"] || null,
    description,
    isbn10,
    isbn13,
    publishYear,
    publisher: meta["dc.publisher"] || meta["publisher.name"] || null,
    language: meta["dc.language"] || "en",
    coverUrl: null,
    openLibraryKey: null,
    authors,
    sourceUrls: [pdfUrl, landingUri].filter(
      (u, i, arr) => typeof u === "string" && u.length > 0 && arr.indexOf(u) === i,
    ),
    rawData: {
      oapenId: meta["dc.identifier.uri"],
      subject: meta["dc.subject.classification"] || meta["dc.subject.other"],
      type: meta["dc.type"],
      doi: meta["oapen.identifier.doi"],
    },
  };
}

module.exports = {
  oapenFetch,
  findItemsBySubject,
  getItemMetadata,
  getItemBitstreams,
  getCollections,
  getItemByHandle,
  mapOapenMetadata,
};
