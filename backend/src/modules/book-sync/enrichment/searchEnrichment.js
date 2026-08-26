const { prisma } = require("../../../shared/lib/db");
const { searchDuckDuckGo, fetchPageContent } = require("../utils/duckduckgo.client");

async function enrichBooksWithSearch({ batchSize = 20, concurrency = 3, allowedTags = null } = {}) {
  let totalEnriched = 0;

  while (true) {
    const allBooks = await prisma.book.findMany({
      where: {
        sourceTags: { equals: ["CSPC_LIBRARY"] },
      },
      include: { authors: { select: { name: true } } },
      take: batchSize * 3,
    });

    if (allBooks.length === 0) break;
    const tagFiltered = allowedTags ? allBooks.filter(b => (b.sourceTags||[]).some(t => allowedTags.includes(t))) : allBooks;
    if (tagFiltered.length === 0 && allowedTags) { console.log(`[bookSync] No ${allowedTags.join(",")} books need search enrichment`); break; }
    // Replace allBooks with tagFiltered for subsequent batch logic
    allBooks.length = 0; allBooks.push(...tagFiltered);

    const batch = allBooks.filter((b) => {
      const desc = b.description || "";
      if (desc.length < 200) return true;
      if (desc.match(/^[\d\w\s,;:.\-/]+pages/i)) return true;
      return false;
    });

    if (batch.length === 0) break;

    let enriched = 0;
    let idx = 0;

    function parseBookInfo(book) {
      const titlePart = book.title?.split("/")[0]?.trim() || book.title;
      const authorPart = book.title?.split("/")[1]?.trim() || "";
      const authorFromDb = book.authors?.map((a) => a.name).join(", ") || "";
      const author = authorFromDb || authorPart.split(",")[0]?.trim() || "";
      return { title: titlePart, author };
    }

    function isRelevantContent(content, book) {
      if (!content) return false;
      const lower = content.toLowerCase();
      if (book.isbn13 && content.includes(book.isbn13)) return true;
      if (book.isbn10 && content.includes(book.isbn10)) return true;
      const { title, author } = parseBookInfo(book);
      const titleWords = title.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
      const titleMatchCount = titleWords.filter((w) => lower.includes(w)).length;
      const titleRelevant = titleMatchCount >= Math.ceil(titleWords.length * 0.7);
      if (author) {
        const authorWords = author.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
        const authorMatchCount = authorWords.filter((w) => lower.includes(w)).length;
        const authorRelevant = authorMatchCount >= Math.ceil(authorWords.length * 0.5);
        return titleRelevant && authorRelevant;
      }
      return titleRelevant;
    }

    async function processNext() {
      while (idx < batch.length) {
        const book = batch[idx++];
        try {
          const { title, author } = parseBookInfo(book);
          const queries = [
            `"${title}" ${author} description`,
            `"${title}" ${author} summary`,
            `"${title}" ${author} overview`,
          ];
          let content = "";
          const skipDomains = ["amazon.com", "amazon.co", "barnesandnoble.com", "ebay.com"];
          for (const query of queries) {
            if (content.length > 3000) break;
            const results = await searchDuckDuckGo(query, { limit: 3 });
            for (const r of results) {
              if (!r.url || content.length > 5000) break;
              if (r.url.includes("duckduckgo.com")) continue;
              if (skipDomains.some((d) => r.url.includes(d))) continue;
              if (r.snippet && r.snippet.length > 100) {
                if (isRelevantContent(r.snippet, book)) content += r.snippet + "\n\n";
              }
              if (content.length < 3000) {
                try {
                  const page = await fetchPageContent(r.url);
                  if (page?.content && page.content.length > 200) {
                    if (isRelevantContent(page.content, book)) content += page.content.substring(0, 3000) + "\n\n";
                  }
                } catch (_) {}
              }
            }
          }
          if (content.length > 100) {
            const truncated = content.substring(0, 10000);
            await prisma.book.update({
              where: { id: book.id },
              data: { description: truncated },
            });
            enriched += 1;
            console.log(`[bookSync] Enriched "${book.title}" with ${truncated.length} chars`);
          }
        } catch (err) {
          console.warn(`[bookSync] Search enrichment failed for "${book.title}":`, err.message);
        }
      }
    }

    const workers = Array.from({ length: Math.min(concurrency, batch.length) }, () => processNext());
    await Promise.all(workers);
    totalEnriched += enriched;
  }

  return { booksEnriched: totalEnriched };
}

module.exports = { enrichBooksWithSearch };
