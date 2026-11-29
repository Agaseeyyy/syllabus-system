"use strict";

// §129 — masked key-material sweep of the local clone DB and local logs.
// NEVER prints a key value or fragment: only counts and line numbers are emitted.
// Loads the feature-worktree backend/.env (DATABASE_URL) quietly.

import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env", quiet: true });
const { prisma, Prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db");

const out = { generatedAt: new Date().toISOString(), db: {}, notes: [] };
try {
  const q = async (label, sql) => {
    const rows = await prisma.$queryRaw(sql);
    out.db[label] = Number(rows[0]?.n ?? 0);
  };
  await q("oracleTaggedRows", Prisma.sql`SELECT count(*)::bigint AS n FROM book_chunk WHERE "pageIdentity"->>'oracle' = 'true'`);
  await q("sourceUrl_credentialHits", Prisma.sql`SELECT count(*)::bigint AS n FROM book_chunk WHERE "sourceUrl" ILIKE '%key=%' OR "sourceUrl" ILIKE '%AIza%' OR "sourceUrl" ILIKE '%api_key=%' OR "sourceUrl" ILIKE '%apikey=%' OR "sourceUrl" ILIKE '%access_token=%'`);
  await q("sourceUrl_credentialHits_oracleTagged", Prisma.sql`SELECT count(*)::bigint AS n FROM book_chunk WHERE ("pageIdentity"->>'oracle' = 'true') AND ("sourceUrl" ILIKE '%key=%' OR "sourceUrl" ILIKE '%AIza%' OR "sourceUrl" ILIKE '%api_key=%' OR "sourceUrl" ILIKE '%apikey=%' OR "sourceUrl" ILIKE '%access_token=%')`);
  await q("pageIdentity_credentialHits", Prisma.sql`SELECT count(*)::bigint AS n FROM book_chunk WHERE "pageIdentity"::text ILIKE '%key=%' OR "pageIdentity"::text ILIKE '%AIza%' OR "pageIdentity"::text ILIKE '%api_key=%' OR "pageIdentity"::text ILIKE '%apikey=%' OR "pageIdentity"::text ILIKE '%access_token=%'`);
  await q("pageIdentity_credentialHits_oracleTagged", Prisma.sql`SELECT count(*)::bigint AS n FROM book_chunk WHERE ("pageIdentity"->>'oracle' = 'true') AND ("pageIdentity"::text ILIKE '%key=%' OR "pageIdentity"::text ILIKE '%AIza%' OR "pageIdentity"::text ILIKE '%api_key=%' OR "pageIdentity"::text ILIKE '%apikey=%' OR "pageIdentity"::text ILIKE '%access_token=%')`);

  // Any other jsonb/text column that could hold provenance/events/attempts.
  const cols = await prisma.$queryRaw(Prisma.sql`
    SELECT table_name AS t, column_name AS c FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (column_name ~* 'provenance|evidence|attempt|event|sourceurl|pageidentity|diagnostic|payload')
    ORDER BY table_name, column_name`);
  out.db.scannedColumns = cols.map(r => `${r.t}.${r.c}`);
  // Only generic credential markers are searched; no values are selected/printed.
  const dynamic = [];
  for (const { t, c } of cols) {
    const rows = await prisma.$queryRaw(Prisma.sql`SELECT count(*)::bigint AS n FROM ${Prisma.raw(`"${t}"`)} WHERE ${Prisma.raw(`"${c}"`)}::text ILIKE '%AIza%' OR ${Prisma.raw(`"${c}"`)}::text ILIKE '%api_key=%'`);
    if (Number(rows[0]?.n ?? 0) > 0) dynamic.push({ location: `${t}.${c}`, count: Number(rows[0].n) });
  }
  out.db.otherCredentialHits = dynamic; // location + count only, never a value
} catch (error) {
  out.dbError = String(error?.message ?? error);
} finally {
  await prisma.$disconnect();
}
console.log(JSON.stringify(out, null, 2));
