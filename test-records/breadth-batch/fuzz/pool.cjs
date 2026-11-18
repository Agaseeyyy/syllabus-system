// Build a reproducible pool of catalog books that have embeddings + chunks,
// excluding the canonical pair and every book used in prior test specs.
process.chdir("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend");
const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db/index.js");
const fs = require("fs");

(async () => {
  try {
    // prior used ids from specs + run payloads
    const specsDir = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/breadth-batch";
    const used = new Set(["cmtsgcryz0062cz8ky1ao6x74", "cmu1j2t6d01al9g8kdbhbzzku"]);
    for (const root of [specsDir + "/specs", specsDir + "/runs", specsDir + "/runs2", specsDir + "/fuzz"]) {
      if (!fs.existsSync(root)) continue;
      for (const f of fs.readdirSync(root, { recursive: true })) {
        if (!f.endsWith(".json")) continue;
        let txt;
        try { txt = fs.readFileSync(root + "/" + f, "utf8"); } catch { continue; }
        for (const m of txt.matchAll(/cm[a-z0-9]{20,}/g)) used.add(m[0]);
      }
    }
    // Sample 400 random-ish qualifying books using md5 ordering on id (deterministic).
    const rows = await prisma.$queryRawUnsafe(`
      SELECT b.id, b.title, b."publishYear", b.publisher, b."sourceTags",
             md5(b.id) AS ord,
             (SELECT left(c.content, 320) FROM book_chunk c WHERE c."bookId"=b.id ORDER BY c."chunkIndex" LIMIT 1) AS chunk0
      FROM book b
      WHERE b.embedding IS NOT NULL
        AND EXISTS (SELECT 1 FROM book_chunk c WHERE c."bookId"=b.id)
        AND b.id <> ALL($1::text[])
      ORDER BY md5(b.id)
      LIMIT 400`, [[...used]]);
    const pool = rows.map(r => ({
      id: r.id, title: r.title, publishYear: r.publishYear, publisher: r.publisher,
      sourceTags: r.sourceTags, chunk0: (r.chunk0 || "").replace(/<[^>]+>/g, " ").slice(0, 240),
    }));
    fs.writeFileSync("/tmp/opencode/fuzz/catalog-pool.json", JSON.stringify(pool, null, 2));
    console.log("excluded ids:", used.size, "pool:", pool.length);
    console.log(JSON.stringify(pool.slice(0, 12), null, 2));
  } catch (e) { console.log("ERR", e.message); }
  finally { await prisma.$disconnect(); }
})();
