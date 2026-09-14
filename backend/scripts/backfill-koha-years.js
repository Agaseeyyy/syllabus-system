"use strict";

// Backfill publishYear for KOHA (CSPC_LIBRARY) books whose batch sync left
// it null. QA finding: 100% of KOHA-only rows shipped "(unknown year)" in
// citations — the school's recency requirement ("prefer newer editions")
// was unenforceable because the years do not exist in the DB.
//
// The batch items API does not return publication years; the MARC biblio
// endpoint does (264$c / 260$c — already parsed by koha.client.getMiblioMarc).
// This script re-fetches MARC per biblioId and writes the parsed year.
// It runs OFFLINE of the sync schedule: re-run after any KOHA sync.
//
// Safety: KOHA_MIN_YEAR floor (2020) applies — anything older is still
// stored verbatim (never fabricated), but flagged in the log; records whose
// MARC year is unparseable keep null (never guessed from call numbers:
// accession dates masquerade as years there — measured: "UTH BHS M194p 2026"
// is a 2026 accession stamp on an unpublished thesis).

const { config } = require("dotenv");
if (process.env.DATABASE_URL === undefined) config({ path: require("path").resolve(__dirname, "../.env") });

const { prisma } = require("../src/shared/lib/db");
const { resolveOfficialLibrarySource } = require("../src/modules/book-sync/clients/koha.adapter");

const BATCH = 50;
const MAX_PER_BATCH = 500;

async function main() {
  const source = resolveOfficialLibrarySource();
  if (!source) {
    console.error("OFFICIAL_LIBRARY_URL not set — cannot fetch MARC");
    process.exit(1);
  }

  let processed = 0;
  let updated = 0;
  let stillNull = 0;
  let noMarc = 0;

  while (processed < MAX_PER_BATCH) {
    const rows = await prisma.book.findMany({
      where: {
        publishYear: null,
        sourceTags: { array_contains: "CSPC_LIBRARY" },
        rawData: { path: ["biblioId"], not: null },
      },
      orderBy: { id: "asc" },
      take: BATCH,
      select: { id: true, rawData: true, title: true },
    });
    if (rows.length === 0) break;
    for (const row of rows) processed++;

    for (const row of rows) {
      const biblioId = row.rawData?.biblioId;
      if (!biblioId) continue;
      const marc = await source.getBiblioMarc(biblioId).catch(() => null);
      if (!marc || typeof marc.publishYear !== "number") {
        noMarc++;
        continue;
      }
      await prisma.book.update({ where: { id: row.id }, data: { publishYear: marc.publishYear } });
      updated++;
      if (marc.publishYear < 2020) {
        console.warn(`[koha-year-backfill] pre-2020 year kept verbatim: ${row.title?.slice(0, 50)} (${marc.publishYear})`);
      }
    }
    console.log(`[koha-year-backfill] processed ${processed} | updated ${updated} | no-MARC ${noMarc}`);
  }

  // Report residual
  const remaining = await prisma.book.count({
    where: {
      publishYear: null,
      sourceTags: { array_contains: "CSPC_LIBRARY" },
      rawData: { path: ["biblioId"], not: null },
    },
  });
  stillNull = remaining;
  console.log(`DONE: processed=${processed} updated=${updated} noMarc=${noMarc} stillNull=${stillNull}`);
  await prisma.$disconnect();
  process.exit(0);
}

main().catch(async (e) => {
  console.error("FATAL:", e?.message);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
