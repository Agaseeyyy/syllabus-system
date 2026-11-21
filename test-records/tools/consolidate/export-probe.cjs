"use strict";
// Offline export probe: parse accepted field HTML through the SAME
// templates/builder/html-parse.js the DOCX/PDF exporter uses. Non-mutating.
const fs = require("fs");
const { parseHtmlToParagraphs } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/templates/builder/html-parse.js");
const [contentFile, field, tag] = process.argv.slice(2);
const draft = JSON.parse(fs.readFileSync(contentFile, "utf8"));
const html = draft.contents?.[field] ?? (draft.resources?.contents?.[field]);
const paras = parseHtmlToParagraphs(html);
const json = JSON.stringify(paras, null, 2);
const out = {
  tag, field,
  htmlLen: typeof html === "string" ? html.length : null,
  htmlTable: typeof html === "string" ? (html.match(/<table\b/gi) || []).length : null,
  htmlTh: typeof html === "string" ? (html.match(/<th\b/gi) || []).length : null,
  htmlCenter: typeof html === "string" ? (html.match(/text-align:\s*center/gi) || []).length : null,
  htmlBooksStrong: typeof html === "string" ? (html.match(/<strong>\s*books\s*<\/strong>/gi) || []).length : null,
  htmlListStyle: typeof html === "string" ? (html.match(/data-list-style\s*=/gi) || []).length : null,
  paragraphs: paras.length,
  tableParagraphs: paras.filter(p => p.table || p.isTable || p.rows).length,
  listParagraphs: paras.filter(p => p.list || p.listLevel !== undefined || p.indentLeft > 0).length,
  runsWithText: paras.reduce((n, p) => n + (p.runs || []).filter(r => r.text && String(r.text).trim()).length, 0),
  sampleKeys: [...new Set(paras.flatMap(p => Object.keys(p)))].slice(0, 30),
  tableSample: JSON.stringify(paras.find(p => p.table || p.isTable || p.rows) ?? null).slice(0, 1600),
};
fs.writeFileSync(`/tmp/opencode/consolidate/${tag}-export-probe.json`, JSON.stringify(out, null, 2));
fs.writeFileSync(`/tmp/opencode/consolidate/${tag}-export-paragraphs.json`, json);
console.log(JSON.stringify(out, null, 2));
