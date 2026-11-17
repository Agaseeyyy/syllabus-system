"use strict";
// THROWAWAY analysis script. Lives ONLY in /tmp/opencode/search-analysis/.
// Read-only: uses the exact embedOne() from the search path, then SELECT-only
// pgvector queries against the prod clone. No writes/migrations/config edits.
const fs = require("fs");
const path = require("path");

const REPO = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const MODEL_PATH = path.join(REPO, "backend/src/modules/book-lookup/lib/embedding.model.js");
const { embedOne } = require(MODEL_PATH);
const { Client } = require(path.join(REPO, "node_modules/pg"));
const { Prisma } = require(path.join(REPO, "backend/src/shared/lib/db/generated/prisma"));

function databaseUrl() {
  const env = fs.readFileSync(path.join(REPO, "backend/.env"), "utf8");
  const m = env.match(/^DATABASE_URL="?([^"\r\n]+)"?/m);
  if (!m) throw new Error("DATABASE_URL not found");
  return m[1];
}

const QUERIES = [
  // real / relevant
  { q: "cisco packet tracer", cls: "real" },
  { q: "networking fundamentals", cls: "real" },
  { q: "web systems and technologies", cls: "real" },
  { q: "data structures and algorithms", cls: "real" },
  { q: "database management systems", cls: "real" },
  { q: "object oriented programming", cls: "real" },
  // Filipino real
  { q: "mga pangunahing konsepto ng networking", cls: "filipino" },
  { q: "pagpapatupad ng web system", cls: "filipino" },
  // garbage
  { q: "zzqqxx99887766nonsense", cls: "garbage" },
  { q: "qqqzzz", cls: "garbage" },
  { q: "0xDEADBEEF", cls: "garbage" },
  { q: "asdfghjkl", cls: "garbage" },
  { q: "lorem ipsum dolor sit amet", cls: "garbage-borderline" },
  // ambiguous single common words
  { q: "systems", cls: "ambiguous" },
  { q: "introduction", cls: "ambiguous" },
  { q: "management", cls: "ambiguous" },
];

const FLOORS = [0.25, 0.30, 0.35, 0.40, 0.45, 0.50];
const vecStr = (v) => `[${v.join(",")}]`;

async function top30(client, vector) {
  // SELECT-only. Exact same ORDER BY as findBooksByVectorSimilarity (repo:90-92).
  const rows = await client.query(
    `SELECT b.id, b.title,
            1 - (b.embedding <=> $1::vector) AS similarity
     FROM book b
     WHERE b.embedding IS NOT NULL
     ORDER BY b.embedding <=> $1::vector
     LIMIT 30`,
    [vecStr(vector)],
  );
  return rows.rows;
}

function stats(rows) {
  const sims = rows.map((r) => Number(r.similarity));
  const at = (rank) => (rank <= sims.length ? sims[rank - 1] : null);
  const counts = {};
  for (const f of FLOORS) counts[f.toFixed(2)] = sims.filter((s) => s >= f).length;
  return {
    max: sims.length ? +Math.max(...sims).toFixed(4) : null,
    rank1: at(1) != null ? +at(1).toFixed(4) : null,
    rank3: at(3) != null ? +at(3).toFixed(4) : null,
    rank8: at(8) != null ? +at(8).toFixed(4) : null,
    rank15: at(15) != null ? +at(15).toFixed(4) : null,
    rank30: at(30) != null ? +at(30).toFixed(4) : null,
    counts,
    all30: sims.map((s) => +s.toFixed(4)),
    topRows: rows.slice(0, 10).map((r) => ({ id: r.id, title: r.title, sim: +Number(r.similarity).toFixed(4) })),
  };
}

// Bucketed global histogram over ALL embedded books, SELECT-only.
async function histogram(client, vector) {
  const rows = await client.query(
    `WITH s AS (
       SELECT 1 - (embedding <=> $1::vector) AS similarity FROM book WHERE embedding IS NOT NULL
     )
     SELECT width_bucket(similarity, 0.0, 1.0, 20) AS bucket,
            count(*) AS n,
            round(min(similarity)::numeric, 4) AS lo,
            round(max(similarity)::numeric, 4) AS hi
     FROM s GROUP BY bucket ORDER BY bucket`,
    [vecStr(vector)],
  );
  return rows.rows.map((r) => ({
    bucket: Number(r.bucket),
    lo: r.lo,
    hi: r.hi,
    n: Number(r.n),
  }));
}

async function keywordOverlap(client, query, rows) {
  // Approximate the service's keyword path: case-insensitive substring of the
  // FULL query in title (book-lookup.service.js:229). Also report a token-level
  // "any content token appears in title" rule for evaluating option B.
  const toks = query.toLowerCase().match(/[a-z0-9]+/g) || [];
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const res = await client.query(
    `SELECT id, title, description FROM book WHERE id = ANY($1::text[])`,
    [ids],
  );
  const titleById = new Map(res.rows.map((r) => [r.id, (r.title || "").toLowerCase()]));
  return rows.map((r) => {
    const t = titleById.get(r.id) || "";
    return {
      id: r.id,
      sim: +Number(r.similarity).toFixed(4),
      fullSubstr: t.includes(query.toLowerCase().trim()),
      anyToken: toks.some((tok) => tok.length >= 3 && t.includes(tok)),
    };
  });
}

(async () => {
  const client = new Client({ connectionString: databaseUrl(), connectionTimeoutMillis: 10000 });
  await client.connect();
  const db = await client.query("SELECT current_database() AS db");
  console.log("DB=" + db.rows[0].db);

  const results = [];
  let embedCalls = 0;
  const embedStarted = Date.now();
  for (const item of QUERIES) {
    const vec = await embedOne(item.q); // reuse EXACT search-path function
    embedCalls++;
    const rows = await top30(client, vec);
    const s = stats(rows);
    s.query = item.q;
    s.cls = item.cls;
    // keyword overlap on top-30 for every query (feeds option B analysis)
    s.overlap = await keywordOverlap(client, item.q, rows);
    results.push(s);
    console.error(
      `[${item.cls}] "${item.q}": max=${s.max} r1=${s.rank1} r8=${s.rank8} r30=${s.rank30} ` +
        `counts=${JSON.stringify(s.counts)} (${Date.now() - embedStarted}ms)`,
    );
  }

  // Global histogram for one garbage + one real query (both embedOne, counted).
  const garbageVec = await embedOne("zzqqxx99887766nonsense"); embedCalls++;
  const realVec = await embedOne("cisco packet tracer"); embedCalls++;
  const histGarbage = await histogram(client, garbageVec);
  const histReal = await histogram(client, realVec);
  console.error("GLOBAL_HIST_GARBAGE=" + JSON.stringify(histGarbage));
  console.error("GLOBAL_HIST_REAL=" + JSON.stringify(histReal));

  const out = { db: db.rows[0].db, embedCalls, queries: results, histGarbage, histReal };
  fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(out, null, 2));
  console.error("WROTE results.json; embedOne calls=" + embedCalls);
  await client.end();
})().catch((e) => {
  console.error("FATAL", e && e.stack || e);
  process.exit(1);
});
