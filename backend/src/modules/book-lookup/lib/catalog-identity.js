"use strict";

const { prisma } = require("../../../shared/lib/db");
const { Prisma } = require("../../../shared/lib/db/generated/prisma");

// Text only locates candidates. The AI owner confirms bibliographic facts and
// rejects ambiguity; a title substring never establishes identity by itself.
async function resolveCatalogCandidates({ bookIds = [], citationIds = [], citationTexts = [] } = {}, client = prisma) {
  const matches = [];
  if (bookIds.length) matches.push(Prisma.sql`b.id IN (${Prisma.join(bookIds)})`);
  for (const id of citationIds) {
    if (id.startsWith("b:")) matches.push(Prisma.sql`EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(b."sourceUrls", '[]'::jsonb)) url WHERE substring(url from 'biblionumber=([0-9]+)') = ${id.slice(2)})`);
    if (id.startsWith("d:")) matches.push(Prisma.sql`(lower(COALESCE(b."rawData"->>'doi', b."rawData"->>'DOI', b."rawData"->>'Doi', '')) = ${id.slice(2).toLowerCase()} OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(b."sourceUrls", '[]'::jsonb)) url WHERE lower(rtrim(url, '.')) = ${`https://doi.org/${id.slice(2).toLowerCase()}`}))`);
  }
  for (const text of citationTexts) matches.push(Prisma.sql`length(b.title) >= 3 AND position(lower(b.title) in lower(${text})) > 0`);
  if (!matches.length) return [];
  const rows = await client.$queryRaw(Prisma.sql`SELECT b.id FROM book b WHERE (${Prisma.join(matches.map(match => Prisma.sql`(${match})`), " OR ")}) ORDER BY b.id LIMIT 101`);
  if (rows.length > 100) throw new Error("Citation identity is ambiguous. Select catalog records with exact identifiers.");
  return client.book.findMany({ where: { id: { in: rows.map(row => row.id) } }, include: { authors: true } });
}

module.exports = { resolveCatalogCandidates };
