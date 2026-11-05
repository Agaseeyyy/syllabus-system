"use strict";

const { prisma } = require("../../../shared/lib/db");
const { Prisma } = require("../../../shared/lib/db/generated/prisma");
const { createKohaMetadataSnapshot, isCurrentKohaMetadataSnapshot } = require("../utils/koha-record-metadata");

// Acquire and consume in one request. No snapshots or catalog records are written.
async function readKohaContents(identity) {
  const id = String(identity?.biblionumber ?? "");
  if (!/^\d+$/.test(id)) return null;
  const url = `https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=${id}`;
  const records = async () => {
    const candidates = await prisma.$queryRaw(Prisma.sql`SELECT id, title, subtitle, isbn10, isbn13, description, "sourceUrls" FROM book WHERE "sourceUrls"::text ILIKE ${`%${id}%`}`);
    return candidates.filter(record => Array.isArray(record.sourceUrls) && record.sourceUrls.some(source => {
      try { return new URL(source).searchParams.getAll("biblionumber").includes(id); } catch { return false; }
    }));
  };
  const before = await records();
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10000), headers: { Accept: "text/html" } });
  if (!response.ok || response.redirected || response.url !== url || !response.headers.get("content-type")?.toLowerCase().includes("text/html") || !response.body) return null;
  const reader = response.body.getReader();
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_000_000) { await reader.cancel(); return null; }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const html = Buffer.concat(parts.map(part => Buffer.from(part))).toString("utf8");
  const after = await records();
  const now = Date.now();
  const snapshot = createKohaMetadataSnapshot(html, url, identity, before, after, now);
  const current = await records();
  return isCurrentKohaMetadataSnapshot(snapshot, current, Date.now(), 60_000) ? snapshot : null;
}

module.exports = { readKohaContents };
