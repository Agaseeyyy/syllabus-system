const { prisma, Prisma } = require("../../../shared/lib/db");
const { fetchWithTimeout, extractDescriptionFromHtml } = require("../../book-lookup");
const { runBatched } = require("../utils/batch");

async function backfillDescriptions({ batchSize = 20, concurrency = 5, allowedTags = null } = {}) {
  let totalUpdated = 0;
  let idleRounds = 0;

  while (true) {
    const tagFilters = allowedTags?.length
      ? Prisma.join(
          allowedTags.map(
            (t) => Prisma.sql`"sourceTags" @> ${JSON.stringify([t])}::jsonb`,
          ),
          " OR ",
        )
      : null;
    const books = await prisma.$queryRaw(Prisma.sql`
      SELECT id, title, "sourceUrls"
      FROM "book"
      WHERE (description IS NULL OR btrim(description) = '')
        AND jsonb_typeof("sourceUrls") = 'array'
        AND jsonb_array_length("sourceUrls") > 0
        ${tagFilters ? Prisma.sql`AND (${tagFilters})` : Prisma.empty}
      ORDER BY id ASC
      LIMIT ${batchSize}
    `);

    if (books.length === 0) break;

    let updated = 0;

    await runBatched(
      books,
      async (book) => {
        const urls = (book.sourceUrls || []).filter((u) => !u.includes("handle.net"));

        for (const url of urls) {
          try {
            let html = null;

            try {
              const response = await fetchWithTimeout(url, { timeout: 15000 });
              const contentType = response.headers.get("content-type") || "";
              if (contentType.includes("text/html")) {
                html = await response.text();
                if (html.length < 5000 && /challenge|captcha|bot|cookie/i.test(html)) {
                  html = null;
                }
              }
            } catch (_) {}

            if (html && !extractDescriptionFromHtml(html)) {
              html = null;
            }

            if (html) {
              const desc = extractDescriptionFromHtml(html);
              if (desc && desc.length > 50) {
                await prisma.book.update({
                  where: { id: book.id },
                  data: { description: desc },
                });
                console.log(`[bookSync] Backfilled description for "${book.title}" (${desc.length} chars)`);
                updated += 1;
                break;
              }
            }
          } catch (_) {}
        }
      },
      { concurrency },
    );
    if (updated === 0) {
      idleRounds += 1;
      if (idleRounds >= 3) {
        console.warn(
          `[bookSync] Description backfill made no progress for ${idleRounds} rounds, stopping`,
        );
        break;
      }
    } else {
      idleRounds = 0;
    }
    totalUpdated += updated;
  }

  return { descriptionsBackfilled: totalUpdated };
}

module.exports = { backfillDescriptions };
