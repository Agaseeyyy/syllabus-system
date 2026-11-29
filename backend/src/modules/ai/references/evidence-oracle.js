"use strict";

// §117 — judge-time evidence oracle (Phase 1).
//
// Claim → resolve identity → retrieve evidence → anchor with provenance →
// UNCHANGED judge → cache. This module only SUPPLIES text. It has no access to
// the judge criteria, the evidence gate, the verdict classes or the caps; the
// planner feeds its records through the very same `admissibleEvidence`, §76
// selector, `decide()` and §112 assessor used for local chunks. If nothing
// passes the identity gate, nothing is staged and the honest refusal stands.
//
// Production-inert by default: EVIDENCE_ORACLE_ENABLED=false (env read per
// call, like the §66/§113 kill switches). All network work is bounded by an
// injected fetch and a per-week / per-run budget; every failure degrades.

const { createHash, randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { prisma, Prisma } = require("../../../shared/lib/db");
const { ORACLE_BASIS } = require("./constants");
const { withOracleProvenance } = require("./evidence-bundle");

const ORACLE_ENV_KEYS = [
  "EVIDENCE_ORACLE_ENABLED", "EVIDENCE_ORACLE_ZENODO", "EVIDENCE_ORACLE_OPENLIBRARY",
  "EVIDENCE_ORACLE_GOOGLE_BOOKS", "EVIDENCE_ORACLE_PUBLISHER", "EVIDENCE_ORACLE_FETCHES_PER_WEEK",
  "EVIDENCE_ORACLE_MAX_WEEKS", "EVIDENCE_ORACLE_GLOBAL_FETCH_BUDGET", "EVIDENCE_ORACLE_WEEK_TIMEOUT_MS",
  "EVIDENCE_ORACLE_TOTAL_BUDGET_MS", "EVIDENCE_ORACLE_TTL_MS", "EVIDENCE_ORACLE_MAX_PDF_BYTES",
  "EVIDENCE_ORACLE_MAX_LINES", "GOOGLE_BOOKS_API_KEY",
];

const DEFAULTS = Object.freeze({
  enabled: false,
  zenodo: true, openlibrary: true, google: true, publisher: false,
  fetchesPerWeek: 2, maxWeeks: 19, globalFetchBudget: 12, weekTimeoutMs: 20000,
  totalBudgetMs: 60000, ttlMs: 7 * 24 * 60 * 60 * 1000, maxPdfBytes: 2500000, maxLines: 12,
});

// Mirrors the planner's weekGapEnv: read per call, 0/empty = default, strings
// other than "false" enable a toggle. Kept local so no existing module changes.
function oracleEnv(name, fallback, env = process.env, { integer = false } = {}) {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  if (!integer) return raw;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}
function oracleFlag(name, fallback, env = process.env) {
  const raw = oracleEnv(name, fallback ? "true" : "false", env);
  return String(raw).toLowerCase() !== "false" && String(raw) !== "0";
}
function isOracleEnabled(env = process.env) {
  return oracleFlag("EVIDENCE_ORACLE_ENABLED", DEFAULTS.enabled, env);
}

const sha = value => createHash("sha256").update(String(value ?? "")).digest("hex");
const collapse = value => String(value ?? "").replace(/\s+/g, " ").trim();
const FUNCTION_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "for", "to", "as", "at", "by", "with", "from", "into", "per", "via", "its", "their", "using", "use", "based"]);
function stem(word) {
  const base = String(word).replace(/'s$/, "");
  const pluralEs = base.match(/(?:s|x|z|ch|sh)es$/);
  const stripped = pluralEs ? base.slice(0, -2) : base.replace(/(?:ing|ed|s)$/, "");
  return stripped.length >= 4 ? stripped : base;
}
function tokensOf(text) {
  return [...new Set(collapse(text).toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter(token => token.length >= 3 && !FUNCTION_WORDS.has(token)).map(stem))];
}
// Same test as the planner's `mentionsComponent`: at least one content token
// of the component must be present. Missing subsets are the judge's call.
function lineMentions(line, topic) {
  const needed = tokensOf(topic);
  if (!needed.length) return false;
  const haystack = new Set(tokensOf(line));
  return needed.some(token => haystack.has(token));
}
function topicScore(line, topic) {
  const needed = tokensOf(topic);
  if (!needed.length) return 0;
  const haystack = new Set(tokensOf(line));
  return needed.filter(token => haystack.has(token)).length / needed.length;
}
const wordCount = text => collapse(text).split(/\s+/).filter(Boolean).length;
const normalizeIsbn = value => String(value ?? "").replace(/[\s-]/g, "").trim();
const normalizeText = value => collapse(String(value ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"'));

// ---- §129 — secret hygiene at every non-fetch boundary ----------------------
// A keyed URL may exist ONLY as the argument to ctx.get(). These two helpers
// are the single choke point for provenance, cache rows, attempts/events and
// diagnostics, so a future rung cannot persist a credential by accident.
const MASKED_KEY = "AIza<MASKED>";
const CREDENTIAL_QUERY_KEYS = new Set(["key", "api_key", "apikey", "token", "access_token"]);
function sanitizeSourceUrl(url) {
  if (typeof url !== "string" || !url) return url;
  const hashAt = url.indexOf("#");
  const hash = hashAt === -1 ? "" : url.slice(hashAt);
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const queryAt = beforeHash.indexOf("?");
  if (queryAt === -1) return url;
  const head = beforeHash.slice(0, queryAt);
  // Preserve benign parameters byte-for-byte; drop only credential names,
  // including percent-encoded / mixed-case spellings and repeats.
  const kept = beforeHash.slice(queryAt + 1).split("&").filter(Boolean).filter(param => {
    let name = param.split("=", 1)[0];
    try { name = decodeURIComponent(name.replace(/\+/g, " ")); } catch { /* compare raw */ }
    return !CREDENTIAL_QUERY_KEYS.has(name.toLowerCase());
  });
  return head + (kept.length ? `?${kept.join("&")}` : "") + hash;
}
// Errors are joined into attempts[]/events, so sanitize the whole message.
function redactUrlText(text) {
  return String(text ?? "")
    .replace(/([?&](?:key|api_key|apikey|token|access_token)=)[^&#\s"'`)]+/gi, "$1<REDACTED>")
    .replace(/\bAIza[A-Za-z0-9_-]{8,}\b/g, MASKED_KEY)
    .slice(0, 160);
}

function authorsOf(book) {
  return (Array.isArray(book?.authors) ? book.authors : [])
    .map(author => typeof author === "string" ? author : author?.name)
    .filter(Boolean).map(normalizeText);
}

// ---- 1. Identity resolution — ambiguity is a SKIP, never a guess -----------
function collectDois(book) {
  const values = [];
  for (const url of (Array.isArray(book?.sourceUrls) ? book.sourceUrls : [])) {
    const match = String(url).match(/(10\.\d{4,9}\/[^\s?#'"]+)/i);
    if (match) values.push(match[1].replace(/[.,;]+$/, "").toLowerCase());
  }
  for (const key of ["doi", "DOI", "Doi"]) {
    const value = book?.rawData?.[key];
    if (typeof value === "string" && /^10\.\d{4,9}\//i.test(value.trim())) {
      values.push(value.trim().replace(/^https?:\/\/doi\.org\//i, "").replace(/[.,;]+$/, "").toLowerCase());
    }
  }
  return [...new Set(values)];
}

function resolveIdentity(book) {
  if (!book?.title || typeof book.title !== "string") return null;
  const dois = collectDois(book);
  if (dois.length === 1) return { via: "doi", value: dois[0], alternatives: dois, proof: { doi: dois[0] } };
  if (dois.length > 1) {
    // A Zenodo concept DOI and its version DOI are ONE deposit, not two books.
    // Keep the pair, but the Zenodo rung must prove both recids resolve to the
    // same record before any text is attached. Other DOI pairs stay ambiguous.
    const zenodoIds = dois.map(doi => doi.match(/^10\.5281\/zenodo\.(\d+)$/)?.[1]);
    if (!zenodoIds.every(Boolean)) return null;
    return { via: "doi", value: dois[0], alternatives: dois, proof: { doi: dois[0], candidates: dois } };
  }
  const isbn13 = normalizeIsbn(book.isbn13);
  const isbn10 = normalizeIsbn(book.isbn10);
  if (/^\d{13}$/.test(isbn13)) return { via: "isbn", value: isbn13, proof: { isbn13 } };
  if (/^\d{10}$/.test(isbn10)) return { via: "isbn", value: isbn10, proof: { isbn10 } };
  if (isbn10 && isbn13) return null; // malformed pair — ambiguous
  const authors = authorsOf(book);
  if (authors.length === 1) {
    return { via: "title_author", value: normalizeText(book.title), proof: { title: normalizeText(book.title), author: authors[0] } };
  }
  return null; // zero or several authors: title+author is not a unique identity
}

// The mandatory gate for search-inside / volumes hits. A snippet from another
// book is evidence fabrication, so a hit must prove it IS this edition.
function identityGate(hit, identity) {
  if (!hit || !identity) return false;
  const identifiers = [];
  const add = value => { if (value !== undefined && value !== null) identifiers.push(String(value)); };
  for (const edition of [hit.edition, ...(Array.isArray(hit.editions) ? hit.editions : [])]) {
    add(edition?.key);
    add(edition?.isbn);
    if (Array.isArray(edition?.isbn)) edition.isbn.forEach(add);
    add(edition?.publishers);
  }
  add(hit.isbn);
  add(hit.edition_key);
  if (identity.via === "isbn") {
    return identifiers.some(value => {
      const match = String(value).match(/(\d{13}|\d{10})/);
      return match && normalizeIsbn(match[1]) === identity.value;
    });
  }
  if (identity.via === "title_author") {
    const title = normalizeText(hit.title ?? hit.work?.title ?? "");
    const authors = (Array.isArray(hit.author_name) ? hit.author_name : [hit.author_name])
      .filter(Boolean).map(normalizeText);
    return title === identity.proof.title && authors.includes(identity.proof.author);
  }
  if (identity.via === "doi") {
    return normalizeText(hit.doi ?? hit.metadata?.doi ?? "") === normalizeText(identity.value);
  }
  return false;
}

function isThinRecord(book, chunks = []) {
  const toc = Array.isArray(book?.rawData?.tableOfContents)
    ? book.rawData.tableOfContents.filter(entry => String(entry ?? "").trim().length >= 6) : [];
  const realChunks = (chunks ?? []).filter(chunk => String(chunk?.content ?? "").trim().length >= 12);
  return toc.length === 0 && realChunks.length === 0 && String(book?.description ?? "").trim().length > 0;
}

// ---- 2. Retrieval helpers --------------------------------------------------
// Zenodo's WAF on this VPS refuses browser-shaped UAs from the shared IP but
// serves a plain tool UA (measured 403 vs 200). Publisher HTML still gets a
// browser UA via the per-rung override in fetchPublisher.
const DEFAULT_HEADERS = Object.freeze({
  "User-Agent": "evidence-oracle/1.0",
  Accept: "application/json, text/html, */*",
});
const BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
class OracleBudgetError extends Error {
  constructor(reason) { super(`oracle_budget:${reason}`); this.name = "OracleBudgetError"; this.reason = reason; }
}

function extractPdfText(buffer) {
  try {
    // pdftotext reads stdin ("-") and writes stdout ("-") — no temp files.
    return execFileSync("pdftotext", ["-layout", "-", "-"], {
      input: buffer, encoding: "utf8", maxBuffer: 8 * 1024 * 1024, timeout: 20000,
    });
  } catch {
    return ""; // graceful degradation; the attempt log records extraction_unavailable
  }
}
function stripHtml(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

// ---- Title identity gate for the DOI rungs (§126 D1) ------------------------
// A valid DOI recid family is necessary but NOT sufficient: a Full-Stack Zenodo
// deposit was accepted while resolving the Databases catalog book (D1). DESIGN
// §2/§3 says a DOI whose title tokens disagree with the record is ambiguous,
// and ambiguity is SKIP. Compare distinctive alphanumeric tokens on both sides.
const TITLE_OVERLAP_THRESHOLD = 0.6; // of the SHORTER title's distinctive tokens
const TITLE_STRONG_THRESHOLD = 0.8;  // at/above this the title is decisive

function distinctiveTokens(text) {
  // NFKD + combining-mark strip folds diacritics before tokensOf()'s lowercase,
  // punctuation split, stopword/short-token filter and light stem.
  return new Set(tokensOf(String(text ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")));
}
function authorTokens(values) {
  return distinctiveTokens((Array.isArray(values) ? values : [values]).filter(Boolean).join(" "));
}
function titleIdentityMatch(remoteTitle, catalogTitle, remoteAuthors = [], catalogAuthors = []) {
  const catalog = distinctiveTokens(catalogTitle);
  const remote = distinctiveTokens(remoteTitle);
  const out = { ok: false, reason: null, ratio: 0, overlap: 0, shorter: 0,
    catalogTokens: [...catalog], remoteTokens: [...remote], authorCorroborated: false };
  if (catalog.size < 2) { out.reason = "catalog_title_too_generic"; return out; }
  // Missing/empty remote title is an explicit REJECT. With no title there is
  // nothing to corroborate the DOI against; a fabricated line is worse than a
  // recorded gap (DESIGN §3: "Never attribute a snippet from another book").
  if (!remote.size) { out.reason = "remote_title_missing"; return out; }
  const overlap = [...remote].filter(token => catalog.has(token)).length;
  const shorter = Math.min(remote.size, catalog.size);
  out.overlap = overlap; out.shorter = shorter;
  out.ratio = Number((overlap / shorter).toFixed(3));
  if (out.ratio < TITLE_OVERLAP_THRESHOLD) { out.reason = "title_mismatch"; return out; }
  const ra = authorTokens(remoteAuthors);
  const ca = authorTokens(catalogAuthors);
  if (ra.size && ca.size) {
    const corroborated = [...ra].some(token => ca.has(token));
    out.authorCorroborated = corroborated;
    // Authors corroborate but are never a hard gate (deposits omit/reformat
    // creators). They only break a marginal (<0.8) title match.
    if (!corroborated && out.ratio < TITLE_STRONG_THRESHOLD) { out.reason = "author_mismatch"; return out; }
  }
  out.ok = true;
  return out;
}
function landingTitle(html) {
  const source = String(html ?? "");
  const patterns = [
    /<meta\b[^>]*\b(?:name|property)=["'](?:citation_title|og:title|dc\.title|dc:title)["'][^>]*\bcontent=["']([^"']+)["']/i,
    /<meta\b[^>]*\bcontent=["']([^"']+)["'][^>]*\b(?:name|property)=["'](?:citation_title|og:title|dc\.title|dc:title)["']/i,
    /<title\b[^>]*>\s*([^<]+?)\s*<\/title>/i,
    /<h1\b[^>]*>\s*([^<]+?)\s*<\/h1>/i,
  ];
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (match?.[1]?.trim()) return stripHtml(match[1]).trim();
  }
  return "";
}
function landingAuthors(html) {
  return [...String(html ?? "").matchAll(/<meta\b[^>]*\bname=["']citation_author["'][^>]*\bcontent=["']([^"']+)["']/gi)]
    .map(match => stripHtml(match[1]).trim()).filter(Boolean);
}
function titleRejectAttempt(source, match) {
  return { source, status: "identity_rejected", detail: "title_mismatch",
    titleReason: match.reason, titleRatio: match.ratio };
}

function makeRecord(text, identity, prov) {
  const clean = collapse(text).slice(0, 1600);
  return withOracleProvenance({
    basis: prov.basis, sourceId: prov.bookId, text: clean, locator: prov.locator,
  }, {
    sourceUrl: sanitizeSourceUrl(prov.sourceUrl), method: prov.method, license: prov.license ?? null,
    retrievedAt: prov.retrievedAt,
    matchedIdentity: { via: identity.via, value: identity.value, proof: identity.proof },
    pageIdentity: prov.pageIdentity ?? null,
    checksum: sha(clean),
  });
}

function selectTocLines(text, topic, identity, prov, limit) {
  const lines = String(text ?? "").split(/\r?\n/).map(collapse)
    .filter(line => line.length >= 12 && line.length <= 240)
    .filter(line => !/^(https?:\/\/|doi:)/i.test(line));
  return lines.map((line, index) => ({ line, index, score: topicScore(line, topic) }))
    .filter(entry => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, limit)
    .map(entry => makeRecord(entry.line, identity, {
      ...prov,
      locator: `${prov.locatorPrefix}[${entry.index}]`,
      pageIdentity: { kind: prov.pageKind ?? "toc_index", pageRef: `line:${entry.index + 1}` },
    }));
}

// Rung a — Zenodo OA record (and, for other DOIs, a content-negotiated landing
// page with a PDF link). Both are identity-gated on the exact DOI.
async function fetchZenodoOa(identity, ctx) {
  if (identity.via !== "doi") return { status: "not_applicable", attempts: [{ source: "zenodo", status: "not_applicable" }] };
  const attempts = [];
  const isZenodo = /^10\.5281\/zenodo\./i.test(identity.value);
  if (!isZenodo) return fetchDoiLanding(identity, ctx);
  const recid = identity.value.replace(/^10\.5281\/zenodo\./i, "");
  let json;
  try {
    const { text } = await ctx.get(`https://zenodo.org/api/records/${recid}`, { headers: { Accept: "application/json" } });
    json = JSON.parse(text);
  } catch (error) {
    const status = error instanceof OracleBudgetError ? "budget" : "record_unavailable";
    attempts.push({ source: "zenodo", status, detail: redactUrlText(error?.message ?? error) });
    return { status, attempts };
  }
  const recordDoi = String(json.doi ?? json.metadata?.doi ?? "").toLowerCase();
  const conceptDoi = String(json.conceptdoi ?? "").toLowerCase();
  const family = new Set([String(json.id), String(json.conceptrecid),
    recordDoi.split("/").pop(), conceptDoi.split("/").pop()].filter(Boolean));
  const candidates = identity.alternatives ?? [identity.value];
  if (!candidates.every(doi => family.has(doi.split("/").pop()))) {
    attempts.push({ source: "zenodo", status: "identity_rejected", detail: `${candidates.join(",")} not one Zenodo deposit (${[...family].join(",")})` });
    return { status: "identity_rejected", attempts };
  }
  // DOI family + title must BOTH pass. Check before the PDF fetch so a wrong
  // book never spends a second fetch or gets attributed to the catalog record.
  const remoteTitle = String(json.metadata?.title ?? json.title ?? "");
  const remoteCreators = (Array.isArray(json.metadata?.creators) ? json.metadata.creators : [])
    .map(creator => typeof creator === "string" ? creator
      : creator?.name ?? creator?.person_or_org_name ?? creator?.family_name ?? "").filter(Boolean);
  const titleMatch = titleIdentityMatch(remoteTitle, ctx.book.title, remoteCreators, authorsOf(ctx.book));
  if (!titleMatch.ok) {
    attempts.push(titleRejectAttempt("zenodo", titleMatch));
    return { status: "identity_rejected", attempts };
  }
  if (json.access_right && json.access_right !== "open") {
    attempts.push({ source: "zenodo", status: "closed_access" });
    return { status: "closed_access", attempts };
  }
  const license = json.metadata?.license?.id ?? json.license?.id ?? null;
  const files = Array.isArray(json.files) ? json.files : [];
  const pdf = files.find(file => /\.pdf$/i.test(String(file.key ?? ""))) ?? files.find(file => String(file.type ?? "").toLowerCase() === "pdf");
  if (!pdf) {
    attempts.push({ source: "zenodo", status: "no_pdf" });
    return { status: "no_pdf", attempts };
  }
  const sourceUrl = pdf.links?.content ?? pdf.links?.self ?? null;
  if (!sourceUrl) {
    attempts.push({ source: "zenodo", status: "no_pdf_link" });
    return { status: "no_pdf_link", attempts };
  }
  let buffer;
  try {
    ({ buffer } = await ctx.get(sourceUrl, { raw: true, maxBytes: ctx.maxPdfBytes }));
  } catch (error) {
    const status = error instanceof OracleBudgetError ? "budget" : "pdf_unavailable";
    attempts.push({ source: "zenodo", status, detail: redactUrlText(error?.message ?? error) });
    return { status, attempts };
  }
  const pdfText = extractPdfText(buffer);
  if (!pdfText) {
    attempts.push({ source: "zenodo", status: "extraction_unavailable", detail: "pdftotext produced no text" });
    return { status: "extraction_unavailable", attempts };
  }
  const records = selectTocLines(pdfText, ctx.topic, identity, {
    bookId: ctx.bookId, basis: ORACLE_BASIS.ZENODO_TOC, sourceUrl, license,
    method: "zenodo_oai_pdf", retrievedAt: ctx.retrievedAt, locatorPrefix: `zenodo:${recid}#toc`,
    pageKind: "toc_index",
  }, ctx.maxLines);
  attempts.push({ source: "zenodo", status: records.length ? "ok" : "no_matching_lines", lines: records.length, license });
  return { status: records.length ? "ok" : "no_matching_lines", attempts, records, sourceUrl, license };
}

// DOI content negotiation for OA publisher landings: the landing is fetched
// with the same header/timeout conventions; a PDF link is accepted only when
// the landing's own DOI equals the record's DOI.
async function fetchDoiLanding(identity, ctx) {
  const attempts = [];
  let html;
  try {
    const response = await ctx.get(`https://doi.org/${identity.value}`, { headers: { Accept: "text/html" } });
    html = response.text;
  } catch (error) {
    const status = error instanceof OracleBudgetError ? "budget" : "landing_unavailable";
    attempts.push({ source: "doi_landing", status, detail: redactUrlText(error?.message ?? error) });
    return { status, attempts };
  }
  if (!normalizeText(html).includes(normalizeText(identity.value))) {
    attempts.push({ source: "doi_landing", status: "identity_rejected" });
    return { status: "identity_rejected", attempts };
  }
  // Same title gate as the Zenodo rung: a landing-page DOI alone does not prove
  // the linked PDF belongs to this catalog book. No extractable title = reject.
  const titleMatch = titleIdentityMatch(landingTitle(html), ctx.book.title, landingAuthors(html), authorsOf(ctx.book));
  if (!titleMatch.ok) {
    attempts.push(titleRejectAttempt("doi_landing", titleMatch));
    return { status: "identity_rejected", attempts };
  }
  const pdfUrl = String(html.match(/(https?:[^"'\s<>]+\.pdf[^"'\s<>]*)/i)?.[1] ?? "");
  if (!pdfUrl) {
    attempts.push({ source: "doi_landing", status: "no_pdf" });
    return { status: "no_pdf", attempts };
  }
  let buffer;
  try { ({ buffer } = await ctx.get(pdfUrl, { raw: true, maxBytes: ctx.maxPdfBytes })); }
  catch (error) {
    const status = error instanceof OracleBudgetError ? "budget" : "pdf_unavailable";
    attempts.push({ source: "doi_landing", status, detail: redactUrlText(error?.message ?? error) });
    return { status, attempts };
  }
  const pdfText = extractPdfText(buffer);
  if (!pdfText) { attempts.push({ source: "doi_landing", status: "extraction_unavailable" }); return { status: "extraction_unavailable", attempts }; }
  const records = selectTocLines(pdfText, ctx.topic, identity, {
    bookId: ctx.bookId, basis: ORACLE_BASIS.ZENODO_TOC, sourceUrl: pdfUrl, license: null,
    method: "doi_landing_pdf", retrievedAt: ctx.retrievedAt, locatorPrefix: `doi:${identity.value}#toc`, pageKind: "toc_index",
  }, ctx.maxLines);
  attempts.push({ source: "doi_landing", status: records.length ? "ok" : "no_matching_lines", lines: records.length });
  return { status: records.length ? "ok" : "no_matching_lines", attempts, records, sourceUrl: pdfUrl };
}

// Rung b — Open Library search-inside. Identity gating is MANDATORY: the live
// probe returned real OCR snippets from other books for the same query.
async function fetchOpenLibrary(identity, ctx) {
  const attempts = [];
  const query = encodeURIComponent(ctx.topic);
  const sourceUrl = `https://openlibrary.org/search/inside.json?q=${query}&limit=3&phrase=true&facets=false`;
  let json;
  try {
    const response = await ctx.get(sourceUrl, { headers: { Accept: "application/json" } });
    json = JSON.parse(response.text);
  } catch (error) {
    const status = error instanceof OracleBudgetError ? "budget" : "search_unavailable";
    attempts.push({ source: "openlibrary", status, detail: redactUrlText(error?.message ?? error) });
    return { status, attempts };
  }
  const hits = Array.isArray(json?.hits?.hits) ? json.hits.hits : [];
  const records = [];
  let rejected = 0;
  for (const hit of hits) {
    if (!identityGate(hit, identity)) { rejected++; continue; }
    const edition = hit.edition?.key ?? hit.editions?.[0]?.key ?? "unknown_edition";
    const highlights = Array.isArray(hit.highlight?.text) ? hit.highlight.text : [];
    for (const highlight of highlights) {
      const line = collapse(String(highlight).replace(/\{\{\{|\}\}\}/g, " "));
      if (line.length < 12 || line.length > 240 || !lineMentions(line, ctx.topic)) continue;
      records.push(makeRecord(line, identity, {
        bookId: ctx.bookId, basis: ORACLE_BASIS.OL_SNIPPET, sourceUrl,
        license: null, method: "ol_search_inside", retrievedAt: ctx.retrievedAt,
        locator: `openlibrary:${edition}#p${String(highlight).match(/\b\d{1,4}\b/)?.[1] ?? "?"}`,
        pageIdentity: { kind: "ocr_snippet", pageRef: String(highlight).match(/\b\d{1,4}\b/)?.[1] ?? null },
      }));
      if (records.length >= ctx.maxLines) break;
    }
    if (records.length >= ctx.maxLines) break;
  }
  attempts.push({ source: "openlibrary", status: records.length ? "ok" : "no_admissible_hits", lines: records.length, rejected, hits: hits.length });
  return { status: records.length ? "ok" : "no_admissible_hits", attempts, records, sourceUrl };
}

// Rung c — Google Books volumes. No key => self-disable (anonymous quota is 0).
async function fetchGoogleBooks(identity, ctx) {
  const attempts = [];
  const key = oracleEnv("GOOGLE_BOOKS_API_KEY", "", ctx.env);
  if (!key) { attempts.push({ source: "google_books", status: "no_api_key" }); return { status: "no_api_key", attempts }; }
  const query = identity.via === "isbn" ? `isbn:${identity.value}` : `"${identity.proof.title}"+inauthor:${identity.proof.author ?? ""}`;
  // The keyed URL is the argument to ctx.get() and nothing else. Every
  // provenance/cache/event boundary below uses the key-free sibling.
  const fetchUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=3&key=${encodeURIComponent(key)}`;
  const sourceUrl = sanitizeSourceUrl(fetchUrl);
  let json;
  try { ({ text: json } = await ctx.get(fetchUrl, { headers: { Accept: "application/json" } })); json = JSON.parse(json); }
  catch (error) {
    const status = error instanceof OracleBudgetError ? "budget" : "quota_unavailable";
    attempts.push({ source: "google_books", status, detail: redactUrlText(error?.message ?? error) });
    return { status, attempts };
  }
  const items = Array.isArray(json?.items) ? json.items : [];
  const records = [];
  const rejectionReasons = [];
  for (const item of items) {
    if (!identityGateGoogle(item, identity)) {
      rejectionReasons.push(googleIdentityReason(item, identity));
      continue;
    }
    const snippet = stripHtml(item.searchInfo?.textSnippet ?? "");
    const line = collapse(snippet);
    if (line.length < 12 || !lineMentions(line, ctx.topic)) continue;
    records.push(makeRecord(line, identity, {
      bookId: ctx.bookId, basis: ORACLE_BASIS.GOOGLE_SNIPPET, sourceUrl,
      license: null, method: "google_volumes", retrievedAt: ctx.retrievedAt,
      locator: `google:${item.id}#textSnippet`, pageIdentity: { kind: "product_snippet", pageRef: null },
    }));
    if (records.length >= ctx.maxLines) break;
  }
  // §128 D2 — mirror titleRejectAttempt(): a gate failure is an explicit,
  // reasoned attempt, not a silent `continue`. Keep no_admissible_volumes for
  // the truly-empty / no-snippet cases.
  if (records.length) {
    attempts.push({ source: "google_books", status: "ok", lines: records.length, volumes: items.length });
    return { status: "ok", attempts, records, sourceUrl };
  }
  if (items.length && rejectionReasons.length) {
    const reasons = [...new Set(rejectionReasons)];
    const attempt = { source: "google_books", status: "identity_rejected", detail: reasons[0],
      reasons, rejected: rejectionReasons.length, volumes: items.length };
    attempts.push(attempt);
    return { status: "identity_rejected", attempts, records, sourceUrl };
  }
  attempts.push({ source: "google_books", status: "no_admissible_volumes", lines: 0, volumes: items.length });
  return { status: "no_admissible_volumes", attempts, records, sourceUrl };
}
function googleIdentityReason(item, identity) {
  if (!item) return "no_volume";
  if (identity?.via === "isbn") {
    const ids = item.volumeInfo?.industryIdentifiers;
    return Array.isArray(ids) && ids.length ? "isbn_mismatch" : "no_volume";
  }
  return normalizeText(item.volumeInfo?.title ?? "") ? "title_mismatch" : "no_volume";
}
function identityGateGoogle(item, identity) {
  if (!item || !identity) return false;
  const ids = (item.volumeInfo?.industryIdentifiers ?? []).map(entry => normalizeIsbn(entry?.identifier));
  if (identity.via === "isbn" && ids.includes(identity.value)) return true;
  const title = normalizeText(item.volumeInfo?.title ?? "");
  const authors = (item.volumeInfo?.authors ?? []).map(normalizeText);
  return identity.via === "title_author" && title === identity.proof.title && authors.includes(identity.proof.author);
}

// Rung d — opportunistic publisher/product ToC page. The identity proof is the
// URL already stored on the record; a page we found by searching is not used.
async function fetchPublisher(identity, ctx) {
  const attempts = [];
  const urls = (Array.isArray(ctx.book.sourceUrls) ? ctx.book.sourceUrls : [])
    .filter(url => /^https?:\/\//i.test(url) && !/doi\.org|zenodo\.org|koha/i.test(url)).slice(0, 1);
  if (!urls.length) { attempts.push({ source: "publisher", status: "no_eligible_url" }); return { status: "no_eligible_url", attempts }; }
  const sourceUrl = urls[0];
  let html;
  try { ({ text: html } = await ctx.get(sourceUrl, { headers: { Accept: "text/html", "User-Agent": BROWSER_UA } })); }
  catch (error) {
    const status = error instanceof OracleBudgetError ? "budget" : "page_unavailable";
    attempts.push({ source: "publisher", status, detail: redactUrlText(error?.message ?? error) });
    return { status, attempts };
  }
  if (/captcha|access denied|bot check/i.test(html.slice(0, 4000))) {
    attempts.push({ source: "publisher", status: "bot_challenge" });
    return { status: "bot_challenge", attempts };
  }
  const records = selectTocLines(stripHtml(html).replace(/\t/g, "\n"), ctx.topic, identity, {
    bookId: ctx.bookId, basis: ORACLE_BASIS.PUBLISHER_TOC, sourceUrl, license: null,
    method: "publisher_toc", retrievedAt: ctx.retrievedAt, locatorPrefix: `publisher:${sourceUrl}#toc`, pageKind: "product_toc",
  }, ctx.maxLines);
  attempts.push({ source: "publisher", status: records.length ? "ok" : "no_matching_lines", lines: records.length });
  return { status: records.length ? "ok" : "no_matching_lines", attempts, records, sourceUrl };
}

// ---- 3. Cache: provenance-tagged book_chunk rows, reversible, no migration --
const identityFingerprint = identity => sha(JSON.stringify({ via: identity.via, value: identity.value })).slice(0, 16);

async function readCache(client, { bookId, identity, now = Date.now, ttlMs = DEFAULTS.ttlMs }) {
  const rows = await client.$queryRaw(Prisma.sql`
    SELECT content, "sourceUrl", "pageIdentity" FROM book_chunk
    WHERE "bookId" = ${bookId} AND "pageIdentity"->>'oracle' = 'true'
  `);
  const key = identityFingerprint(identity);
  return (rows ?? []).filter(row => {
    const pi = row.pageIdentity ?? {};
    const at = Date.parse(pi.retrievedAt ?? pi.prov?.retrievedAt ?? "");
    return pi.oracleIdentity === key && Number.isFinite(at) && now() - at <= ttlMs;
  }).map(row => {
    const prov = row.pageIdentity?.prov ?? {};
    return makeRecord(row.content, identity, {
      bookId, basis: prov.basis ?? ORACLE_BASIS.ZENODO_TOC, sourceUrl: sanitizeSourceUrl(row.sourceUrl ?? prov.sourceUrl),
      license: prov.license ?? null, method: prov.method ?? null, retrievedAt: prov.retrievedAt ?? null,
      locator: prov.locator ?? "cache", pageIdentity: prov.pageIdentity ?? null,
    });
  });
}

async function writeCache(client, { bookId, identity, records, now = Date.now }) {
  if (!records.length) return { written: 0 };
  const sourceUrls = [...new Set(records.map(record => sanitizeSourceUrl(record.provenance?.sourceUrl)).filter(Boolean))];
  for (const sourceUrl of sourceUrls) {
    await client.$executeRaw(Prisma.sql`
      DELETE FROM book_chunk WHERE "bookId" = ${bookId} AND "sourceUrl" = ${sourceUrl}
        AND "pageIdentity"->>'oracle' = 'true'
    `);
  }
  const [{ nextIndex }] = await client.$queryRaw(Prisma.sql`
    SELECT COALESCE(MAX("chunkIndex") + 1, 0)::int AS "nextIndex" FROM book_chunk WHERE "bookId" = ${bookId}
  `);
  const key = identityFingerprint(identity);
  const values = records.map((record, index) => {
    // Both the column and the embedded provenance copy are boundaries.
    const sourceUrl = sanitizeSourceUrl(record.provenance?.sourceUrl ?? null);
    const prov = { ...record.provenance, sourceUrl, oracleIdentity: key };
    const pageIdentity = JSON.stringify({ oracle: true, version: 1, oracleIdentity: key, prov });
    return Prisma.sql`(${randomUUID()}, ${bookId}, ${nextIndex + index}, ${record.text}, ${wordCount(record.text)}, ${sourceUrl}, ${pageIdentity}::jsonb, ${new Date(now()).toISOString()}::timestamptz)`;
  });
  await client.$executeRaw(Prisma.sql`
    INSERT INTO book_chunk (id, "bookId", "chunkIndex", content, "tokenCount", "sourceUrl", "pageIdentity", "embeddedAt")
    VALUES ${Prisma.join(values)}
  `);
  return { written: records.length };
}

// ---- 4. Orchestration ------------------------------------------------------
function createEvidenceOracle({ client = prisma, fetchImpl = null, now = Date.now, env = process.env } = {}) {
  const state = { startedAt: now(), globalFetches: 0, weekFetches: new Map() };
  const int = (name, fallback) => oracleEnv(name, fallback, env, { integer: true });
  const fetcher = fetchImpl ?? ((url, options) => globalThis.fetch(url, options));

  function budgetReason(weekKey) {
    if (state.globalFetches >= int("EVIDENCE_ORACLE_GLOBAL_FETCH_BUDGET", DEFAULTS.globalFetchBudget)) return "global_fetch_budget";
    if ((state.weekFetches.get(weekKey) ?? 0) >= int("EVIDENCE_ORACLE_FETCHES_PER_WEEK", DEFAULTS.fetchesPerWeek)) return "per_week_fetch_budget";
    if (now() - state.startedAt >= int("EVIDENCE_ORACLE_TOTAL_BUDGET_MS", DEFAULTS.totalBudgetMs)) return "total_time_budget";
    return null;
  }
  async function get(url, { headers = {}, raw = false, maxBytes = 0, weekKey = "global" } = {}) {
    const reason = budgetReason(weekKey);
    if (reason) throw new OracleBudgetError(reason);
    state.globalFetches += 1;
    state.weekFetches.set(weekKey, (state.weekFetches.get(weekKey) ?? 0) + 1);
    let response;
    try {
      response = await fetcher(url, {
        signal: AbortSignal.timeout(int("EVIDENCE_ORACLE_WEEK_TIMEOUT_MS", DEFAULTS.weekTimeoutMs)),
        headers: { ...DEFAULT_HEADERS, ...headers }, redirect: "follow",
      });
    } catch (error) {
      // A transport error may quote the keyed URL. Re-wrap with a clean stack
      // and preserve `name` so AbortError still propagates to collect().
      const wrapped = new Error(redactUrlText(error?.message ?? error));
      wrapped.name = error?.name ?? "Error";
      throw wrapped;
    }
    if (!response?.ok) throw new Error(`HTTP ${response?.status ?? 0} for ${sanitizeSourceUrl(url)}`);
    if (raw) {
      const buffer = Buffer.from(await response.arrayBuffer());
      if (maxBytes && buffer.byteLength > maxBytes) throw new Error(`body_too_large (${buffer.byteLength} > ${maxBytes})`);
      return { response, buffer };
    }
    return { response, text: await response.text() };
  }

  async function collect({ book, topic, weekRef = "", weekKey = weekRef || book?.id || "week", chunks = [], signal = null } = {}) {
    const result = { identity: null, records: [], attempts: [], sources: [], fromCache: false, skippedReason: null, fetches: 0, weekRef };
    if (!isOracleEnabled(env)) { result.skippedReason = "disabled"; return result; }
    if (!weekScopeTopic(topic)) { result.skippedReason = "no_topic"; return result; }
    if (!isThinRecord(book, chunks)) { result.skippedReason = "not_thin"; return result; }
    const identity = resolveIdentity(book);
    if (!identity) { result.skippedReason = "ambiguous_identity"; return result; }
    result.identity = identity;

    // Cache-first: a fresh cache hit costs zero outbound fetches.
    try {
      const cached = (await readCache(client, { bookId: book.id, identity, now, ttlMs: int("EVIDENCE_ORACLE_TTL_MS", DEFAULTS.ttlMs) }))
        .filter(record => lineMentions(record.text, topic)); // cache is per book, not per week: re-gate every week
      if (cached.length) {
        result.records = cached; result.fromCache = true;
        result.sources = [...new Set(cached.map(record => record.provenance?.method).filter(Boolean))];
        result.attempts.push({ source: "cache", status: "hit", lines: cached.length });
        return result;
      }
    } catch (error) {
      result.attempts.push({ source: "cache", status: "unavailable", detail: redactUrlText(error?.message ?? error) });
    }

    const getForWeek = (url, options = {}) => get(url, { ...options, weekKey });
    const ctx = {
      get: getForWeek, book, bookId: book.id, topic, env, signal, weekKey, retrievedAt: new Date(now()).toISOString(),
      maxLines: int("EVIDENCE_ORACLE_MAX_LINES", DEFAULTS.maxLines), maxPdfBytes: int("EVIDENCE_ORACLE_MAX_PDF_BYTES", DEFAULTS.maxPdfBytes),
    };
    const ladder = [
      { name: "zenodo", enabled: oracleFlag("EVIDENCE_ORACLE_ZENODO", DEFAULTS.zenodo, env), fetch: fetchZenodoOa },
      { name: "openlibrary", enabled: oracleFlag("EVIDENCE_ORACLE_OPENLIBRARY", DEFAULTS.openlibrary, env), fetch: fetchOpenLibrary },
      { name: "google_books", enabled: oracleFlag("EVIDENCE_ORACLE_GOOGLE_BOOKS", DEFAULTS.google, env), fetch: fetchGoogleBooks },
      { name: "publisher", enabled: oracleFlag("EVIDENCE_ORACLE_PUBLISHER", DEFAULTS.publisher, env), fetch: fetchPublisher },
    ];
    for (const rung of ladder) {
      signal?.throwIfAborted();
      // Budget BEFORE enabled (§126 D2): a disabled next rung must not mask an
      // already-exhausted budget as `no_admissible_external_evidence`.
      const reason = budgetReason(weekKey);
      if (reason) { result.skippedReason = reason; result.attempts.push({ source: rung.name, status: "budget", reason }); break; }
      if (!rung.enabled) { result.attempts.push({ source: rung.name, status: "disabled" }); continue; }
      let outcome;
      try { outcome = await rung.fetch(identity, ctx); }
      catch (error) {
        if (error?.name === "AbortError") throw error;
        outcome = { status: "error", attempts: [{ source: rung.name, status: "error", detail: redactUrlText(error?.message ?? error) }] };
      }
      result.attempts.push(...(outcome.attempts ?? []));
      if (outcome.records?.length) {
        result.records = outcome.records;
        result.sources = [rung.name];
        try { await writeCache(client, { bookId: book.id, identity, records: outcome.records, now }); }
        catch (error) { result.attempts.push({ source: "cache", status: "write_failed", detail: redactUrlText(error?.message ?? error) }); }
        break; // ladder-ordered: the first admissible rung wins
      }
    }
    if (!result.records.length && !result.skippedReason) result.skippedReason = "no_admissible_external_evidence";
    result.fetches = state.weekFetches.get(weekKey) ?? 0;
    return result;
  }

  return {
    isEnabled: () => isOracleEnabled(env),
    resolveIdentity, isThinRecord, identityGate, identityGateGoogle,
    collect, readCache: args => readCache(client, args), writeCache: args => writeCache(client, args),
    stats: () => ({ ...state, weekFetches: Object.fromEntries(state.weekFetches) }),
  };
}

function weekScopeTopic(topic) {
  return typeof topic === "string" && topic.trim().length >= 3;
}

module.exports = {
  ORACLE_ENV_KEYS, DEFAULTS, OracleBudgetError, TITLE_OVERLAP_THRESHOLD,
  isOracleEnabled, oracleEnv, oracleFlag, resolveIdentity, identityGate, identityGateGoogle,
  isThinRecord, lineMentions, topicScore, extractPdfText, identityFingerprint, sanitizeSourceUrl,
  distinctiveTokens, authorTokens, titleIdentityMatch, landingTitle, landingAuthors,
  readCache, writeCache, createEvidenceOracle,
};
