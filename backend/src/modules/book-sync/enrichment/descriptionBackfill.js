const { prisma } = require("../../../shared/lib/db");
const { fetchWithTimeout, extractDescriptionFromHtml, extractViaBrowser } = require("../../book-lookup/integrations/content-scraper");

async function backfillDescriptions({ batchSize = 20, concurrency = 5, allowedTags = null } = {}) {
  let totalUpdated = 0;

  while (true) {
    const books = await prisma.book.findMany({
      where: {
        description: null,
        sourceUrls: { not: [] },
      },
      take: batchSize,
    });

    if (books.length === 0) break;
    const filteredByTags = allowedTags ? books.filter(b => (b.sourceTags||[]).some(t => allowedTags.includes(t))) : books;
    if (filteredByTags.length === 0) { if (allowedTags) console.log(`[bookSync] No ${allowedTags.join(",")} books need description backfill`); break; }
    // Use filtered list for processing (reassign via slicing)
    books.length = 0; books.push(...filteredByTags);

    let updated = 0;
    let idx = 0;

    async function processNext() {
      while (idx < books.length) {
        const book = books[idx++];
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

            if (!html) {
              const result = await extractViaBrowser(url).catch(() => null);
              html = result?.rawHtml;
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
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, books.length) }, () => processNext());
    await Promise.all(workers);
    totalUpdated += updated;
  }

  return { descriptionsBackfilled: totalUpdated };
}

module.exports = { backfillDescriptions };
