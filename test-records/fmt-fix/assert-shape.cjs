// §51: assert the five invariants on a rendered proposal cell (FIX A), plus
// category preservation and D2/D3 human-facing message cleanliness.
const fs = require("node:fs");
const path = require("node:path");
const {
  BOOKS_HEADING, LIST_OPEN, LIST_CLOSE, bookItem, escapeHtml,
  isFormattedReferencesCell, booksListEndOffset, appendBooksToReferences,
} = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/references/reference-html");
const { citationLinesFromReferenceText } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/references/citation-matching");
const { citationCellHash } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/references/topic-citation-bindings");

const tag = process.argv[2];
const citation = process.argv[3] || null;
const dir = path.join("/tmp/opencode/breadth/fmt-fix/runs", tag);
const { rendered: after, error } = JSON.parse(fs.readFileSync(path.join(dir, "rendered-cell.json"), "utf8"));
const before = JSON.parse(fs.readFileSync(path.join(dir, "cell-before.json"), "utf8")).text;
const proposal = JSON.parse(fs.readFileSync(path.join(dir, "proposal.json"), "utf8"));
const events = JSON.parse(fs.readFileSync(path.join(dir, "events.json"), "utf8"));
const terminal = JSON.parse(fs.readFileSync(path.join(dir, "terminal.json"), "utf8"));
const bookLists = (html) => [...(html ?? "").matchAll(/<ul\b[^>]*>[\s\S]*?<\/ul>/g)].map((m) => m[0]);

const results = [];
const check = (name, ok, detail = "") => { results.push({ invariant: name, result: ok ? "PASS" : "FAIL", detail }); };
try {
  check("1. <strong>Books</strong> exactly once; byte-equal heading",
    (after.match(/<strong>Books<\/strong>/g) ?? []).length === 1 && after.split("\n")[0] === BOOKS_HEADING,
    `count=${(after.match(/<strong>Books<\/strong>/g) ?? []).length} heading=${after.split("\n")[0] === BOOKS_HEADING}`);

  const lists = bookLists(after);
  const booksList = lists[0] ?? "";
  const items = [...booksList.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
  const addedItemRaw = (booksList.match(/<li><p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1"><span>[\s\S]*?<\/span><\/p><\/li>/) ?? [null])[0];
  check("2. exactly one Books <ul> follows; entries + added item use <li><p><span>",
    isFormattedReferencesCell(after) && typeof booksListEndOffset(after) === "number" &&
    items.length > 0 && items.every((i) => /^<p style="text-align:left[^"]*">[\s\S]*<\/p>$/.test(i)) &&
    Boolean(addedItemRaw),
    `lists=${lists.length} items=${items.length} addedItemCanonical=${Boolean(addedItemRaw)}`);

  // Every pre-existing Books entry is retained verbatim and still occurs once.
  const beforeBooks = bookLists(before)[0] ?? "";
  const canonical = [...beforeBooks.matchAll(/<li>[\s\S]*?<\/li>/g)].map((m) => m[0]);
  check("3. canonical citations occur once and only inside <li>",
    canonical.every((c) => (after.split(c).length - 1) === 1),
    `checked=${canonical.length}`);

  // Derive the actually rendered added item from the Books list (the model may
  // add a URL and inline <em> marks; the item markup is still canonical).
  const afterBooks = bookLists(after)[0] ?? "";
  const beforeItemCount = (beforeBooks.match(/<li>/g) ?? []).length;
  const afterItems = [...afterBooks.matchAll(/<li>[\s\S]*?<\/li>/g)].map((m) => m[0]);
  const added = afterItems[beforeItemCount] ?? null;
  const delta = added ? after.replace(added, "") : null;
  check("4. after.replace(addedItems,'') === before (byte-zero side effects)",
    Boolean(added) ? delta === before : true,
    added ? `equal=${delta === before} addedLen=${added.length} added=${added.slice(0, 80)}` : "skipped (no added item found)");

  const beforeLines = citationLinesFromReferenceText(before);
  const afterLines = citationLinesFromReferenceText(after);
  check("5. read path yields lines + hash consistency",
    afterLines.length === beforeLines.length + (citation ? 1 : 0) &&
    citationCellHash(after) !== citationCellHash(before) &&
    citationCellHash(delta ?? after) === citationCellHash(before),
    `beforeLines=${beforeLines.length} afterLines=${afterLines.length} hashChanged=${citationCellHash(after) !== citationCellHash(before)}`);

  check("6. untouched category groups preserved byte-for-byte",
    bookLists(before).slice(1).every((l, i) => l === bookLists(after)[i + 1]),
    `categories=${bookLists(before).length - 1}`);

  const messages = [terminal.error, terminal.clarificationPrompt,
    ...events.map((e) => `${e.message ?? ""} ${e.detail ?? ""}`),
    ...proposal.groups.map((g) => g.authorization?.operations?.map((o) => o.instruction ?? "").join(" ") ?? ""),
  ].filter(Boolean).join(" || ");
  check("D2/D3. no raw HTML tags or &entity; in human-facing messages",
    !/<[a-z][\s>]/i.test(messages) && !/&(?:amp|lt|gt|quot|#\d+);/i.test(messages),
    `messagesLen=${messages.length}`);
} catch (e) {
  check("assertion harness", false, e.message);
}
fs.writeFileSync(path.join(dir, "invariants.json"), JSON.stringify({ tag, citation, results }, null, 2));
for (const r of results) console.log(`${r.result} | ${r.invariant} | ${r.detail}`);
