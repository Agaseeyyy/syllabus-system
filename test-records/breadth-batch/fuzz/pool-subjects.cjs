process.chdir("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend");
const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db/index.js");
const fs = require("fs");

const KEYWORDS = {
  "cmweqphg30001u9seyysrzc3i": ["computing", "computer", "hardware", "operating system", "digital literacy"],
  "cmweqs6rl0002u9senxnps20m": ["network", "routing", "switching", "cisco", "wireless", "tcp/ip"],
  "cmwh9364l0000emsevbuas6vs": ["research methods", "research methodology", "statistics", "data analysis", "investigation"],
  "cmwh96yj60001emsefioq8yya": ["capstone", "software engineering", "project management", "system development", "thesis"],
  "cmwjqxjlz0002eusegqehxcgr": ["programming", "c++", "object-oriented", "data structures", "algorithm"],
  "cmwkp160n0008qwse55hqkmna": ["computing", "computer architecture", "operating system", "computing discipline", "information technology"],
  "cmwkp1n7r000aqwsex95gwfzr": ["indexing", "abstracting", "cataloging", "information retrieval", "library", "metadata"],
};
const EXCLUDE = ["cmtsgcryz0062cz8ky1ao6x74", "cmu1j2t6d01al9g8kdbhbzzku"];

(async () => {
  try {
    const used = new Set(EXCLUDE);
    const specsDir = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/test-records/breadth-batch";
    for (const root of [specsDir + "/specs", specsDir + "/runs", specsDir + "/runs2"]) {
      if (!fs.existsSync(root)) continue;
      for (const f of fs.readdirSync(root, { recursive: true })) {
        if (!f.endsWith(".json")) continue;
        let txt; try { txt = fs.readFileSync(root + "/" + f, "utf8"); } catch { continue; }
        for (const m of txt.matchAll(/cm[a-z0-9]{20,}/g)) used.add(m[0]);
      }
    }
    const global = JSON.parse(fs.readFileSync("/tmp/opencode/fuzz/catalog-pool.json", "utf8"));
    const subject = {};
    for (const [sid, kws] of Object.entries(KEYWORDS)) {
      const rows = await prisma.$queryRawUnsafe(`
        SELECT b.id, b.title, b."publishYear", b.publisher, b."sourceTags",
               (SELECT left(c.content, 320) FROM book_chunk c WHERE c."bookId"=b.id ORDER BY c."chunkIndex" LIMIT 1) AS chunk0
        FROM book b
        WHERE b.embedding IS NOT NULL AND EXISTS (SELECT 1 FROM book_chunk c WHERE c."bookId"=b.id)
          AND b.id <> ALL($1::text[])
          AND (${kws.map((_,i)=>`b.title ILIKE $${i+2}`).join(" OR ")})
        ORDER BY md5(b.id) LIMIT 24`, [...used], ...kws.map(k=>`%${k}%`));
      subject[sid] = rows.map(r => ({
        id: r.id, title: r.title, publishYear: r.publishYear, publisher: r.publisher,
        sourceTags: r.sourceTags, chunk0: (r.chunk0||"").replace(/<[^>]+>/g," ").slice(0,240),
      }));
    }
    const out = { global, subject, excludedCount: used.size };
    fs.writeFileSync("/tmp/opencode/fuzz/catalog-pool.json", JSON.stringify(out, null, 2));
    console.log("global:", global.length);
    for (const [sid, books] of Object.entries(subject)) console.log(sid, books.length, JSON.stringify(books.slice(0,4).map(b=>b.title)));
  } catch(e) { console.log("ERR", e.message); }
  finally { await prisma.$disconnect(); }
})();
