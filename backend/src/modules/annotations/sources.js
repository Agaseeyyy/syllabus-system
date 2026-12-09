"use strict";

// Grounding sources for a highlight dimension. Only the extracted text is
// stored (never the PDF binary): the snapshot is what the prompt grounds on.

const crypto = require("node:crypto");
const dns = require("node:dns/promises");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const pdfParse = require("pdf-parse");

const { AppError } = require("../../shared/utils/AppError");
const {
  ANNOTATION_SOURCE_MAX_BYTES,
  ANNOTATION_SOURCE_MAX_CHARS,
  ANNOTATION_SOURCE_MAX_PAGES,
} = require("@syllabus-system/shared");

const URL_TIMEOUT_MS = 8000;
const URL_MAX_BYTES = 2 * 1024 * 1024;
const URL_MAX_REDIRECTS = 3;

// ── SSRF guard ─────────────────────────────────────────────────────────────
// A URL source is fetched server-side, so every hop must be public: no
// loopback, private, link-local, CGNAT, multicast or reserved addresses, no
// cloud metadata endpoints, and no hostname that resolves to one.
const BLOCKED_HOSTNAMES = new Set(["localhost", "metadata", "metadata.google.internal", "instance-data"]);
const BLOCKED_V4 = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
];

function v4ToInt(ip) {
  return ip.split(".").reduce((total, part) => (total << 8) + Number(part), 0) >>> 0;
}

function inV4Range(ip, base, bits) {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
}

/** Every address that must never be fetched. Exported for the security tests. */
function isBlockedAddress(address) {
  const value = String(address ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!value) return true;
  if (net.isIPv4(value)) return BLOCKED_V4.some(([base, bits]) => inV4Range(value, base, bits));
  if (net.isIPv6(value)) {
    if (value === "::" || value === "::1") return true;
    if (value.startsWith("::ffff:")) return isBlockedAddress(value.slice("::ffff:".length));
    if (/^(fc|fd)/.test(value)) return true;              // unique-local fc00::/7
    if (/^fe[89ab]/.test(value)) return true;             // link-local fe80::/10
    if (/^ff/.test(value)) return true;                   // multicast ff00::/8
    return false;
  }
  return true;
}

function assertAllowedHostname(hostname) {
  const host = String(hostname ?? "").trim().toLowerCase();
  if (!host) throw fieldError("Enter a valid http(s) URL.", "sources.url");
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw fieldError("That host is not allowed.", "sources.url");
  }
  // A literal address never needs DNS.
  const bare = host.replace(/^\[|\]$/g, "");
  if (net.isIP(bare)) {
    if (isBlockedAddress(bare)) throw fieldError("That address is not allowed.", "sources.url");
    return { literal: true, addresses: [bare] };
  }
  return { literal: false, addresses: [] };
}

async function resolveAndValidate(rawUrl, lookup = dns.lookup) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl ?? "").trim());
  } catch {
    throw fieldError("Enter a valid http(s) URL.", "sources.url");
  }
  if (!/^https?:$/.test(parsed.protocol)) {
    throw fieldError("Only http(s) URLs can be used as sources.", "sources.url");
  }
  const host = assertAllowedHostname(parsed.hostname);
  if (host.literal) return parsed;

  let records;
  try {
    records = await lookup(parsed.hostname, { all: true });
  } catch {
    throw fieldError("That host could not be resolved.", "sources.url");
  }
  const addresses = (Array.isArray(records) ? records : [records]).map(record => record?.address ?? record);
  if (addresses.length === 0 || addresses.some(address => isBlockedAddress(address))) {
    throw fieldError("That host resolves to a private or reserved address.", "sources.url");
  }
  return parsed;
}

/**
 * Connect-time lookup. Validation before the request is not enough: a rebinding
 * host can resolve publicly once and privately a moment later, so every address
 * the socket is about to dial goes through the same blocked-range policy.
 */
function createSafeLookup(baseLookup = dns.lookup) {
  return function safeLookup(hostname, options, callback) {
    const settings = typeof options === "number" ? { family: options } : { ...(options ?? {}) };
    baseLookup(hostname, { ...settings, all: true })
      .then(records => {
        const list = (Array.isArray(records) ? records : [records])
          .filter(Boolean)
          .map(record => ({
            address: record.address ?? record,
            family: record.family ?? (net.isIPv6(record.address ?? record) ? 6 : 4),
          }));
        if (list.length === 0) {
          return callback(Object.assign(new Error("host has no address"), { code: "ENOTFOUND" }));
        }
        const blocked = list.find(entry => isBlockedAddress(entry.address));
        if (blocked) {
          return callback(Object.assign(new Error(`blocked address ${blocked.address}`), { code: "EBLOCKED", address: blocked.address }));
        }
        if (settings.all) return callback(null, list);
        return callback(null, list[0].address, list[0].family);
      })
      .catch(error => callback(error));
  };
}

/**
 * One GET through node core so the socket can be given a validating `lookup`.
 * The hostname stays in the request target and TLS SNI, so virtual hosting and
 * certificates behave exactly as before; only the dialed address is checked.
 */
function requestOnce(target, { lookup, timeoutMs = URL_TIMEOUT_MS, maxBytes = URL_MAX_BYTES }) {
  return new Promise((resolve, reject) => {
    const client = target.protocol === "https:" ? https : http;
    const request = client.request(target, {
      method: "GET",
      lookup,
      headers: { accept: "text/html,text/plain;q=0.9,*/*;q=0.5" },
    }, response => {
      const chunks = [];
      let received = 0;
      let settled = false;
      const finish = error => {
        if (settled) return;
        settled = true;
        if (error) reject(error);
        else resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        });
      };
      response.on("data", chunk => {
        received += chunk.length;
        if (received > maxBytes) {
          response.destroy();
          request.destroy(Object.assign(new Error("source too large"), { code: "ETOOLARGE" }));
          return;
        }
        chunks.push(Buffer.from(chunk));
      });
      response.on("end", () => finish());
      response.on("error", finish);
    });
    request.setTimeout(timeoutMs, () => request.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    request.on("error", error => reject(error));
    request.end();
  });
}

function fieldError(message, path) {
  const error = new AppError(message, 422);
  error.fieldErrors = [{ path: path ?? "sources", message }];
  return error;
}

function squash(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

async function extractPdfSource({ buffer, filename }) {
  if (!buffer?.length) throw fieldError("Upload a PDF file.");
  if (buffer.length > ANNOTATION_SOURCE_MAX_BYTES) {
    throw fieldError("That PDF is larger than 20 MB.", "sources.file");
  }

  let parsed;
  try {
    parsed = await pdfParse(buffer, { max: ANNOTATION_SOURCE_MAX_PAGES });
  } catch {
    throw fieldError("That file could not be read as a PDF.", "sources.file");
  }
  if ((parsed.numpages ?? 0) > ANNOTATION_SOURCE_MAX_PAGES) {
    throw fieldError(`A PDF may have at most ${ANNOTATION_SOURCE_MAX_PAGES} pages.`, "sources.file");
  }

  const text = squash(parsed.text).slice(0, ANNOTATION_SOURCE_MAX_CHARS);
  if (!text) {
    // A scanned PDF is images only: there is nothing to ground on.
    throw fieldError("That PDF has no selectable text. Upload a text-based PDF.", "sources.file");
  }

  return {
    kind: "pdf",
    filename: String(filename ?? "document.pdf").slice(0, 200),
    sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
    text,
    fetchedAt: new Date().toISOString(),
    state: "ready",
  };
}

const TAG_RE = /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi;
const ENTITY_RE = /&(amp|lt|gt|quot|#39|nbsp);/g;
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: " " };

function decodeEntities(value) {
  return value.replace(ENTITY_RE, (_match, name) => ENTITIES[name] ?? " ");
}

async function fetchUrlSource(rawUrl, { lookup = dns.lookup, request = requestOnce } = {}) {
  const url = String(rawUrl ?? "").trim();
  // SSRF refusals are validation errors, not "pending": nothing is fetched.
  let target = await resolveAndValidate(url, lookup);
  const connectLookup = createSafeLookup(lookup);

  try {
    for (let hop = 0; hop <= URL_MAX_REDIRECTS; hop += 1) {
      const response = await request(target, { lookup: connectLookup });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.location;
        if (!location || hop === URL_MAX_REDIRECTS) {
          return pendingSource(url, "The page redirected too many times. Saved as pending; retry later.");
        }
        // Every hop is validated like the original target; the socket lookup
        // validates again at connect time, which closes the DNS-rebinding gap.
        target = await resolveAndValidate(new URL(location, target.href).href, lookup);
        continue;
      }

      if (response.status < 200 || response.status >= 300) {
        return pendingSource(url, `The page answered ${response.status}. Saved as pending; retry later.`);
      }

      const raw = response.body ?? "";
      const text = squash(decodeEntities(raw.replace(TAG_RE, " "))).slice(0, ANNOTATION_SOURCE_MAX_CHARS);
      if (!text) return pendingSource(url, "The page had no readable text. Saved as pending; retry later.");
      return { kind: "url", url, text, fetchedAt: new Date().toISOString(), state: "ready" };
    }
    return pendingSource(url, "The page redirected too many times. Saved as pending; retry later.");
  } catch (error) {
    // A refusal on a redirect hop is a validation error, never "pending": the
    // caller must see why the URL was rejected.
    if (error?.status) throw error;
    if (error?.code === "ETOOLARGE") {
      return pendingSource(url, "The page is larger than 2 MB. Saved as pending; retry later.");
    }
    if (error?.code === "EBLOCKED") {
      throw fieldError("That host resolves to a private or reserved address.", "sources.url");
    }
    return pendingSource(url, `Could not fetch the page within ${URL_TIMEOUT_MS / 1000}s. Saved as pending; retry later.`);
  }
}

function pendingSource(url, message) {
  return { kind: "url", url, text: "", fetchedAt: new Date().toISOString(), state: "pending", message };
}

module.exports = { createSafeLookup, extractPdfSource, fetchUrlSource, isBlockedAddress, requestOnce, resolveAndValidate, URL_MAX_BYTES };
