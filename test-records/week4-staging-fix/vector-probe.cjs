"use strict";
// READ-ONLY: raw vector rank of the enriched Full-Stack book under Week 4's
// exact live compound query and under each constituent line. No writes/judge.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const B = path.resolve(__dirname, "../../backend");
const { embedOne } = require(path.join(B, "src/modules/book-lookup/lib/embedding.model"));
const { findBooksByVectorSimilarity } = require(path.join(B, "src/modules/book-lookup/embedding.repository"));
const { CATALOG_SOURCE_TAGS } = require(path.join(B, "src/modules/ai/references/constants"));

const BOOK_ID = "cmtyr3mfv01bx0g8kat1zmoo7";
const PROBE = JSON.parse(fs.readFileSync(path.join(__dirname, "probe.json"), "utf8"));
const subject = PROBE.courseSubject;
const context = q => [subject.title, subject.code, q].filter(Boolean).join(". ");

(async () => {
  const out = [];
  for (const phrase of [PROBE.liveCompoundPhrase, ...PROBE.week4.topics.map(t => t.text), "Express.js", "HTTP requests"]) {
    const vector = await embedOne(context(phrase));
    for (const sourceTag of CATALOG_SOURCE_TAGS) {
      const rows = await findBooksByVectorSimilarity(vector, { limit: 100, sourceTag, excludeBookIds: [], minSimilarity: 0 });
      const ranks = rows.map((row, index) => ({ rank: index + 1, id: row.id, similarity: row.similarity }));
      const target = ranks.find(row => row.id === BOOK_ID);
      out.push({ phrase, sourceTag, rowsReturned: rows.length, target });
      console.log(`${JSON.stringify(phrase.slice(0, 48))} tag=${sourceTag} rows=${rows.length} target=${target ? `rank ${target.rank} sim ${target.similarity}` : "absent"}`);
    }
  }
  fs.writeFileSync(path.join(__dirname, "vector-probe.json"), JSON.stringify(out, null, 2));
})().catch(e => { console.error(e); process.exit(1); });
