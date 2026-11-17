"use strict";
// THROWAWAY: Emulate the EXACT live hybridSearch+repo SQL for the battery,
// using embedOne (same as search) and the SAME floor/keyword/RRF logic, to
// reproduce what the UI actually returns. SELECT-only.
const fs = require("fs");
const path = require("path");
const REPO = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const { embedOne } = require(path.join(REPO, "backend/src/modules/book-lookup/lib/embedding.model"));
const { Client } = require(path.join(REPO, "node_modules/pg"));
const DATABASE_URL = fs.readFileSync(path.join(REPO, "backend/.env"), "utf8").match(/^DATABASE_URL="?([^"\r\n]+)"?/m)[1];
const RRF_K = 60;
const vecStr = (v) => `[${v.join(",")}]`;

const QS = [
  ["cisco packet tracer", "real"], ["networking fundamentals", "real"],
  ["web systems and technologies", "real"], ["data structures and algorithms", "real"],
  ["database management systems", "real"], ["object oriented programming", "real"],
  ["mga pangunahing konsepto ng networking", "filipino"], ["pagpapatupad ng web system", "filipino"],
  ["zzqqxx99887766nonsense", "garbage"], ["qqqzzz", "garbage"], ["0xDEADBEEF", "garbage"],
  ["asdfghjkl", "garbage"], ["lorem ipsum dolor sit amet", "garbage-borderline"],
  ["systems", "ambiguous"], ["introduction", "ambiguous"], ["management", "ambiguous"],
];
(async () => {
  const c = new Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 10000 });
  await c.connect();
  for (const [q, cls] of QS) {
    const v = await embedOne(q);
    const lim = 8;
    const fetchLimit = 24;
    // vector path with current floor 0.25 (repo:85)
    const vr = await c.query(
      `SELECT b.id, b.title, 1 - (b.embedding <=> $1::vector) AS similarity
       FROM book b WHERE b.embedding IS NOT NULL AND 1 - (b.embedding <=> $1::vector) >= 0.25
       ORDER BY b.embedding <=> $1::vector LIMIT $2`, [vecStr(v), fetchLimit]);
    // keyword path (service.js:226-235) - substring on title/author
    const kr = await c.query(
      `SELECT b.id, b.title FROM book b
       LEFT JOIN "_AuthorToBook" ab ON ab."A" = b.id
       LEFT JOIN author a ON a.id = ab."B"
       WHERE b.title ILIKE $1 OR a.name ILIKE $1
       ORDER BY b.title LIMIT 25`, ["%" + q + "%"]);
    const kwr = [];
    const seen = new Set();
    for (const row of kr.rows) { if (!seen.has(row.id)) { seen.add(row.id); kwr.push(row); } }
    // RRF merge (service.js:170-220)
    const krank = new Map(kwr.map((b,i)=>[b.id,i+1]));
    const vrank = new Map(vr.rows.map((b,i)=>[b.id,i+1]));
    const byId = new Map();
    for (const b of kwr) byId.set(b.id, b);
    for (const b of vr.rows) if (!byId.has(b.id)) byId.set(b.id, b);
    const scored = [...byId].map(([id,b]) => {
      const k=krank.get(id), v=vrank.get(id);
      let s=0; if(k!=null) s+=1/(RRF_K+k); if(v!=null) s+=1/(RRF_K+v);
      return {id, title:b.title, s};
    }).sort((a,b)=>b.s-a.s).slice(0,lim);
    const withSim = scored.map(x => {
      const vrow = vr.rows.find(r=>r.id===x.id);
      return {sim: vrow?+Number(vrow.similarity).toFixed(4):null, kw: krank.has(x.id), title:x.title.slice(0,60)};
    });
    console.log(`[${cls}] "${q}" vecTop=${vr.rows.length} kwTop=${kwr.length} returned=${scored.length}`);
    for (const x of withSim) console.log(`   sim=${x.sim} kw=${x.kw} | ${x.title}`);
  }
  await c.end();
})().catch(e=>{console.error(e.stack||e);process.exit(1)});
