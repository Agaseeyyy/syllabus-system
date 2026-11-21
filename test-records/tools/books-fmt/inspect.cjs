const fs = require("fs");
const g = JSON.parse(fs.readFileSync("/tmp/opencode/books-fmt/groups.json", "utf8"));
const grp = g[0];
const s = grp.changes;
const count = (re) => (s.match(re) || []).length;
console.log("=== VERBATIM changes (JSON-escaped, full) ===");
console.log(JSON.stringify(s));
console.log("=== COUNTS ===");
console.log("len:", s.length);
console.log("<ul:", count(/<ul/gi));
console.log("data-list-style:", count(/data-list-style/gi));
console.log("<li>:", count(/<li\b/gi));
console.log("Books heading (<strong>Books</strong>):", count(/<strong>\s*Books\s*<\/strong>/gi));
console.log("Books (any word):", count(/Books/gi));
console.log("biblionumber=:", count(/biblionumber=/gi));
console.log("newlines:", count(/\n/g));
console.log("=== VERBATIM metadata ===");
console.log(JSON.stringify(grp.metadata, null, 2).slice(0, 6000));
console.log("=== authorization summary ===");
console.log(JSON.stringify({
  keys: Object.keys(grp.authorization || {}),
  mode: grp.authorization?.mode,
  operations: grp.authorization?.operations,
}, null, 2).slice(0, 4000));
