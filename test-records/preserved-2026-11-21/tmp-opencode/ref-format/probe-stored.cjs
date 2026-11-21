// READ-ONLY probe: inspect stored weekly `references` cells in the clone DB.
const { Client } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/pg");
const fs = require("fs");
const env = fs.readFileSync("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env", "utf8");
const url = env.match(/^DATABASE_URL="?([^"\n]+)"?/m)[1];
(async () => {
  const c = new Client({ connectionString: url });
  await c.connect();
  const { rows } = await c.query("SELECT id, contents FROM syllabus ORDER BY id");
  const out = [];
  for (const r of rows) {
    const lp = r.contents?.learning_plan || [];
    lp.forEach((row, i) => {
      const ref = row.references;
      if (typeof ref === "string" && ref.length) {
        out.push({ syllabus: r.id, row: i, week: String(row.time_frame ?? "").replace(/<[^>]*>/g, ""), length: ref.length,
          hasHtmlTag: /<\/?[a-z][^>]*>/i.test(ref), newlineCount: (ref.match(/\n/g) || []).length,
          doubleNewlineCount: (ref.match(/\n\n/g) || []).length,
          hasUrl: /https?:\/\//i.test(ref),
          value: ref });
      }
    });
  }
  console.log(JSON.stringify(out, null, 2));
  await c.end();
})().catch(e => { console.error(e); process.exit(1); });
