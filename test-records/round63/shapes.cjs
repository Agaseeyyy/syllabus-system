"use strict";
// Non-mutating shape-count probe for the V1-V4 live sweep.
// Reads run-job.mjs output and extracts the persisted field texts from
// groups[].changes.values[].value.text (the operations shape) as well as the
// scalar/array change shapes used by the full/segment paths.
const fs = require("fs");
const file = process.argv[2];
const job = JSON.parse(fs.readFileSync(file, "utf8"));
const final = job.final ?? {};
const proposal = final.result?.proposal ?? final.proposal ?? {};
const groups = proposal.groups ?? [];

const count = (s, re) => (String(s).match(re) ?? []).length;
const counts = (s) => {
  if (typeof s !== "string") return { type: typeof s, note: "non-string skipped" };
  return {
    len: s.length,
    ul: count(s, /<ul\b/gi),
    ol: count(s, /<ol\b/gi),
    li: count(s, /<li\b/gi),
    data_list_style: count(s, /data-list-style\s*=/gi),
    books_strong: count(s, /<strong>\s*books\s*<\/strong>/gi),
    newlines: (s.match(/\n/g) ?? []).length,
    table: count(s, /<table\b/gi),
    thead: count(s, /<thead\b/gi),
    tbody: count(s, /<tbody\b/gi),
    th: count(s, /<th\b/gi),
    td: count(s, /<td\b/gi),
    center: count(s, /text-align\s*:\s*center/gi),
    canon_books_heading: (s.match(/<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1\.15"><span><strong>Books<\/strong><\/span><\/p>/g) ?? []).length,
    canon_list_open: (s.match(/<ul data-list-style="disc" data-list-indent="36" data-list-hanging="18"/g) ?? []).length,
    canon_item_open: (s.match(/<li><p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1"><span>/g) ?? []).length,
    centered_bold_titles_before_table: count(s, /<p\b[^>]*text-align\s*:\s*center[^>]*>\s*(?:<span>\s*)?<(strong|b)\b>[^<]*<\/\1>\s*(?:\<\/span\s*>\s*)?<\/p>\s*(?:<table\b|<!--)/gi),
  };
};

const texts = [];
for (const group of groups) {
  const key = group.targetSection ?? "?";
  const ch = group.changes;
  if (Array.isArray(ch?.values)) {
    for (const [i, payload] of ch.values.entries()) {
      const value = payload?.value;
      const text = typeof value === "string" ? value : typeof value?.text === "string" ? value.text : null;
      if (typeof text === "string") texts.push({ field: key, valueIndex: i, operation: group.operation ?? payload?.operationId, text, rich: Boolean(value?.marks) });
    }
  } else if (typeof ch === "string") {
    texts.push({ field: key, valueIndex: 0, operation: group.operation, text: ch });
  } else if (Array.isArray(ch)) {
    for (const [i, c] of ch.entries()) {
      const text = typeof c === "string" ? c : (c?.text ?? c?.value ?? c?.content ?? c?.html);
      if (typeof text === "string") texts.push({ field: key, valueIndex: i, operation: group.operation, text });
    }
  }
}

const fields = {};
for (const t of texts) {
  (fields[t.field] ??= []).push({ valueIndex: t.valueIndex, operation: t.operation, rich: t.rich, ...counts(t.text) });
}
const aggregate = {
  books_fields: 0,
  canonical_books_fields: 0,
  plain_books_fields: 0,
  rubric_fields: 0,
  rubric_tables: 0,
  rubric_center_ok: 0,
  centered_titles_total: 0,
};
for (const t of texts) {
  const c = counts(t.text);
  if (c.books_strong) {
    aggregate.books_fields += 1;
    if (c.canon_books_heading && c.canon_list_open && c.li && c.data_list_style) aggregate.canonical_books_fields += 1;
    if (c.newlines && !c.ul) aggregate.plain_books_fields += 1;
  }
  if (c.table || c.thead) {
    aggregate.rubric_fields += 1;
    aggregate.rubric_tables += c.table;
    if (c.th && c.center && c.centered_bold_titles_before_table) aggregate.rubric_center_ok += 1;
  }
  aggregate.centered_titles_total += c.centered_bold_titles_before_table;
}
const out = {
  tag: job.tag, jobId: job.jobId, status: final.status, reasonCode: final.reasonCode ?? "",
  clarificationKind: final.clarificationKind ?? "", proposalId: proposal.proposalId ?? "",
  groups: groups.length, fields, aggregate,
};
const outFile = file.replace(/-job\.json$/, "-shapes.json");
fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
