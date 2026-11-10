const fs = require("node:fs");
const path = require("node:path");
const {
  OAPEN_CSV_URL,
  OAPEN_CSV_CACHE_PATH,
  OAPEN_CSV_MAX_AGE_MS,
  OAPEN_IT_CLASSIFICATION,
} = require("../utils/constants");

// OAPEN's /rest search API is closed to our hosts (403) and their OAI-PMH has
// no keyword/year query. The official daily CSV feed is open and carries the
// fields the catalogue needs, so discovery is: build an eligible corpus from
// the feed (English, recent, Computing/IT, has a PDF), then rank it against the
// AI-generated course keywords — the same relevance layer OpenAlex uses.
//
// Note: generateKeywords() returns ONE de-duplicated flat list, so keywords
// here carry no course identity and selection/capping is global, exactly as in
// the OpenAlex path. Per-course selection would need a structured keyword
// export from the generator (shared with OpenAlex), which is out of scope here.

// RFC-4180 CSV row parser. The feed quotes fields containing commas and uses
// "" for embedded quotes; splitting on commas naively corrupts every title
// with a subtitle.
function parseCsvLine(line) {
  const out = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { out.push(field); field = ""; }
    else field += ch;
  }
  out.push(field);
  return out;
}

// Full CSV text -> array of row objects keyed by header name. Handles quoted
// fields that contain newlines by accumulating until quotes balance.
function parseCsv(text) {
  const rows = [];
  let header = null;
  let buffer = "";
  let inQuotes = false;
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    if (ch === "\n" && !inQuotes) {
      const line = buffer.replace(/\r$/, "");
      buffer = "";
      if (!line) continue;
      if (!header) { header = parseCsvLine(line); continue; }
      const values = parseCsvLine(line);
      const row = {};
      for (let i = 0; i < header.length; i++) row[header[i]] = values[i] ?? "";
      rows.push(row);
    } else buffer += ch;
  }
  if (buffer.trim()) {
    const values = parseCsvLine(buffer.replace(/\r$/, ""));
    if (header) {
      const row = {};
      for (let i = 0; i < header.length; i++) row[header[i]] = values[i] ?? "";
      rows.push(row);
    }
  }
  return rows;
}

function parseYear(value) {
  const v = String(value ?? "").trim().slice(0, 4);
  if (!/^\d{4}$/.test(v)) return null;
  const n = Number(v);
  return n >= 1000 && n <= new Date().getFullYear() + 1 ? n : null;
}

function isEnglish(value) {
  return /^eng?\b/i.test(String(value ?? "").trim());
}

function isItPrimary(classification) {
  return String(classification ?? "")
    .trim()
    .toLowerCase()
    .startsWith(OAPEN_IT_CLASSIFICATION);
}

// Classification is the eligibility guard, not a title heuristic: a book whose
// PRIMARY Thema class is Medicine can still mention "artificial intelligence"
// in its title (skin-cancer detection, agriculture modelling), and admitting
// those diluted the shelf. Only the primary class decides.

// Only a real PDF counts: bitstream lists also carry epub and extracted .txt
// sidecars, and ingestTextFast's PDF branch needs the PDF itself.
function firstPdfUrl(raw) {
  const parts = String(raw ?? "").split("||").map((s) => s.trim()).filter(Boolean);
  return parts.find((u) => /\.pdf(\?|#|$)/i.test(u)) || null;
}

function firstIsbn(raw) {
  const parts = String(raw ?? "").split(";").map((s) => s.replace(/[^0-9Xx]/g, "")).filter(Boolean);
  const isbn13 = parts.find((v) => v.length === 13);
  const isbn10 = parts.find((v) => v.length === 10);
  return { isbn13: isbn13 || null, isbn10: isbn10 || null };
}

function splitList(raw) {
  return String(raw ?? "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}

// Map one eligible CSV row into the shape upsertBook expects.
function mapOapenCsvRow(row) {
  const title = String(row["dc.title"] ?? "").trim();
  if (!title) return null;
  const { isbn13, isbn10 } = firstIsbn(row["oapen.relation.isbn"] || row.BITSTREAM_ISBN);
  const pdfUrl = firstPdfUrl(row.BITSTREAM_Download_URL);
  const handle = String(row["dc.identifier.uri"] ?? "").trim() || null;
  const publisher =
    String(row["oapen.relation.isPublishedBy_publisher.name"] ?? "").trim() ||
    String(row["oapen.relation.isPublishedBy"] ?? "").trim() ||
    null;

  return {
    title,
    subtitle: String(row["dc.title.alternative"] ?? "").trim() || null,
    description: String(row["dc.description.abstract"] ?? "").trim() || null,
    isbn10,
    isbn13,
    publishYear: parseYear(row["dc.date.issued"]),
    publisher,
    language: "en",
    coverUrl: String(row.BITSTREAM_THUMBNAIL ?? "").trim() || null,
    openLibraryKey: null,
    authors: splitList(row["dc.contributor.author"])
      .concat(splitList(row["dc.contributor.editor"]))
      .map((name) => ({ name, openLibraryKey: null })),
    // PDF first so the ingestion upgrade pass can chunk full text; the handle
    // is the canonical citation target.
    sourceUrls: [pdfUrl, handle].filter((u, i, arr) => typeof u === "string" && u && arr.indexOf(u) === i),
    rawData: {
      oapenId: handle,
      doi: String(row["oapen.identifier.doi"] ?? "").trim() || null,
      type: String(row["dc.type"] ?? "").trim() || null,
      subject:
        String(row["dc.subject.classification.description"] ?? "").trim() ||
        String(row["dc.subject.other"] ?? "").trim() ||
        null,
      oapenCollection: String(row["oapen.collection"] ?? "").trim() || null,
    },
  };
}

// Language + recency + IT-subject guard, then books-only (chapters are part of
// a book and duplicate its metadata).
function isEligibleOapenRow(row, { minYear, booksOnly = true } = {}) {
  if (booksOnly && String(row["dc.type"] ?? "").trim().toLowerCase() !== "book") return false;
  if (!isEnglish(row["dc.language"])) return false;
  const year = parseYear(row["dc.date.issued"]);
  if (year == null || (minYear != null && year < minYear)) return false;
  if (!firstPdfUrl(row.BITSTREAM_Download_URL)) return false;
  return isItPrimary(row["dc.subject.classification.description"]);
}

// Phrases the AI generator emits ("c++ programming textbook") almost never
// appear verbatim, so a whole-phrase substring test scored zero across the
// catalogue. Match significant tokens instead and ignore the words every query
// shares ("textbook", "book", "introduction"), which carry no topical signal.
const KEYWORD_STOPWORDS = new Set([
  "a", "an", "and", "of", "the", "for", "to", "in", "on", "with", "book", "books",
  "textbook", "textbooks", "introduction", "intro", "guide", "handbook", "manual",
  "essentials", "advanced", "basic", "basics", "practical", "principles", "fundamentals",
]);

function keywordTokens(keyword) {
  return String(keyword ?? "")
    .toLowerCase()
    .split(/[^a-z0-9+#]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !KEYWORD_STOPWORDS.has(t));
}

function scoreRow(row, keywords) {
  if (!keywords.length) return 0;
  const blob = [
    row["dc.title"],
    row["dc.title.alternative"],
    row["dc.subject.classification.description"],
    row["dc.subject.other"],
    row["dc.description.abstract"],
  ].join(" ").toLowerCase();
  // Token frequency per keyword: how many distinct significant tokens hit.
  let score = 0;
  for (const kw of keywords) {
    const tokens = [...new Set(keywordTokens(kw))];
    if (tokens.length === 0) continue;
    let hits = 0;
    for (const token of tokens) if (blob.includes(token)) hits += 1;
    // Require at least half the significant tokens (min 1) to count a keyword,
    // so a stray generic word ("data") does not pull in unrelated books.
    if (hits === 0) continue;
    if (hits / tokens.length < 0.5) continue;
    score += hits;
  }
  return score;
}

// Rank the eligible corpus against the AI course keywords and keep the best
// `perKeyword` results overall (the caller's supplementary cap). Rows with no
// keyword hit are dropped: with no query there is nothing to rank on, so an
// empty query list yields no OAPEN books rather than an arbitrary slice.
function selectOapenBooks(rows, { keywords, minYear, maxResults, booksOnly = true }) {
  const eligible = rows.filter((row) => isEligibleOapenRow(row, { minYear, booksOnly }));
  const scored = eligible
    .map((row) => ({ row, score: scoreRow(row, keywords) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score ||
      (parseYear(b.row["dc.date.issued"]) || 0) - (parseYear(a.row["dc.date.issued"]) || 0));
  const limited = maxResults != null ? scored.slice(0, maxResults) : scored;
  return limited.map((entry) => mapOapenCsvRow(entry.row)).filter(Boolean);
}

// Stream the feed line-by-line instead of reading it into one string: the
// 108 MB file parses to a ~3 GB heap and OOMs the worker under Node's default
// limit. Rows are filtered/ranked as they arrive, so only eligible matches are
// ever retained.
async function streamOapenCsv(filePath, onRow) {
  const { createReadStream } = require("node:fs");
  const readline = require("node:readline");
  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  let header = null;
  let pending = "";
  for await (const line of rl) {
    // Quoted fields may contain newlines: accumulate until quotes balance.
    const candidate = pending ? `${pending}\n${line}` : line;
    let quotes = 0;
    for (const ch of candidate) if (ch === '"') quotes++;
    if (quotes % 2 === 1) { pending = candidate; continue; }
    pending = "";
    if (!header) { header = parseCsvLine(candidate); continue; }
    if (!candidate) continue;
    const values = parseCsvLine(candidate);
    const row = {};
    for (let i = 0; i < header.length; i++) row[header[i]] = values[i] ?? "";
    onRow(row);
  }
  if (pending && header) {
    const values = parseCsvLine(pending);
    const row = {};
    for (let i = 0; i < header.length; i++) row[header[i]] = values[i] ?? "";
    onRow(row);
  }
}

// Ensure a fresh CSV is on disk and return its path. Streams the download
// straight to the cache file so the worker never holds the 108 MB body.
async function fetchOapenCsv({ cachePath = OAPEN_CSV_CACHE_PATH, maxAgeMs = OAPEN_CSV_MAX_AGE_MS } = {}) {
  try {
    const stat = fs.statSync(cachePath);
    if (Date.now() - stat.mtimeMs < maxAgeMs) return cachePath;
  } catch { /* no cache yet */ }

  const response = await fetch(OAPEN_CSV_URL, {
    headers: { Accept: "text/csv", "User-Agent": "CSPC-book-sync/OAPEN-CSV" },
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok) {
    const err = new Error(`OAPEN CSV feed failed: ${response.status}`);
    err.status = response.status;
    throw err;
  }
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  const tmp = `${cachePath}.tmp`;
  const { Readable } = require("node:stream");
  const { pipeline } = require("node:stream/promises");
  try {
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(tmp));
    // Atomic swap only after a complete download: a truncated feed must never
    // replace a good cache.
    fs.renameSync(tmp, cachePath);
  } catch (err) {
    // A failed/aborted download leaves a partial .tmp behind; without this it
    // would sit on disk forever beside the real cache.
    try { fs.unlinkSync(tmp); } catch { /* already gone */ }
    throw err;
  }
  return cachePath;
}

// Streaming selection: score eligible rows as they stream past, keep only the
// top `maxResults` by (score, year). Memory stays proportional to the result
// set, not the file.
async function selectOapenBooksFromFile(filePath, { keywords, minYear, maxResults, booksOnly = true }) {
  const kws = (keywords || []).map((k) => String(k).trim().toLowerCase()).filter(Boolean);
  if (kws.length === 0) return [];
  const best = [];
  let scanned = 0;
  await streamOapenCsv(filePath, (row) => {
    scanned += 1;
    if (!isEligibleOapenRow(row, { minYear, booksOnly })) return;
    const score = scoreRow(row, kws);
    if (score <= 0) return;
    const year = parseYear(row["dc.date.issued"]) || 0;
    // Keep a bounded top-N: cheaper than retaining the whole eligible corpus.
    if (maxResults != null && best.length >= maxResults) {
      const worst = best[best.length - 1];
      if (score < worst.score || (score === worst.score && year <= worst.year)) return;
    }
    best.push({ row, score, year });
    best.sort((a, b) => b.score - a.score || b.year - a.year);
    if (maxResults != null && best.length > maxResults) best.length = maxResults;
  });
  return { books: best.map((entry) => mapOapenCsvRow(entry.row)).filter(Boolean), scanned };
}

module.exports = {
  parseCsv,
  parseCsvLine,
  parseYear,
  isEnglish,
  isEligibleOapenRow,
  mapOapenCsvRow,
  selectOapenBooks,
  selectOapenBooksFromFile,
  streamOapenCsv,
  fetchOapenCsv,
  firstPdfUrl,
};
