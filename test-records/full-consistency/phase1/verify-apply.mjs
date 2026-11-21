import fs from "node:fs";
import pg from "pg";
const dir = "/tmp/opencode/full-consistency/phase1";
const client = new pg.Client({ host: "127.0.0.1", user: "postgres", password: "postgres", database: "syllabus_catalog_prod_clone_20261103" });
await client.connect();
const draft = (await client.query(`select contents, "updatedAt" from syllabus where id='cmwpu9vpe0001qsse6ebwghd8'`)).rows[0];
const prop = (await client.query(`select groups, receipt from syllabus_ai_update where id='prop_2d1be139ebd37c762e13e1f7'`)).rows[0];
const report = { updatedAt: draft.updatedAt, receipt: prop.receipt, checks: [] };
for (const g of prop.groups) {
  const key = g.targetSection;
  const actual = draft.contents[key];
  const expected = g.changes;
  // changes may be scalar (string/array) or {value:...}
  const exp = expected && typeof expected === "object" && !Array.isArray(expected) && Object.prototype.hasOwnProperty.call(expected, "value") ? expected.value : expected;
  const norm = v => typeof v === "string" ? v : JSON.stringify(v);
  const match = norm(actual) === norm(exp);
  const a = norm(actual), e = norm(exp);
  const entry = { key, exactMatch: match, actualLen: a.length, expectedLen: e.length };
  if (!match) { entry.firstDiff = (() => { let i = 0; while (i < a.length && i < e.length && a[i] === e[i]) i++; return { at: i, actual: a.slice(i, i + 160), expected: e.slice(i, i + 160) }; })(); }
  // canonical spot checks
  if (key === "suggested_additional_references") {
    entry.canonicalBooks = /<strong>\s*books\s*<\/strong>/i.test(a) && /<ul[^>]*data-list-style/i.test(a) && /<li[\s>]/i.test(a);
    entry.objectObject = /\[object Object\]/i.test(a);
  }
  if (key === "course_assessment_measures") {
    entry.rubricTable = /<table[\s>]/i.test(a) && /<th[\s>]/i.test(a);
    entry.centeredCells = (a.match(/text-align:\s*center/gi) || []).length;
    entry.boldTitles = (a.match(/<strong[\s>]/gi) || []).length;
  }
  if (key === "learning_plan") {
    const rows = Array.isArray(draft.contents.learning_plan) ? draft.contents.learning_plan : [];
    const refs = rows.map(r => r.references || "");
    entry.weeklyRefs = {
      rows: rows.length,
      multiRefFieldsWithBlankLines: refs.filter(v => v.split(/\n\s*\n/).filter(Boolean).length > 1).every(v => !v || /\n\s*\n/.test(v)),
      withinFieldDuplicates: refs.some(v => { const p = v.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean); return new Set(p.map(x => x.toLowerCase())).size !== p.length; }),
    };
  }
  report.checks.push(entry);
}
fs.writeFileSync(`${dir}/verify-apply.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await client.end();
