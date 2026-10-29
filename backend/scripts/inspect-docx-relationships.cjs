"use strict";
// Read-only sample audit: preserves the actual paragraph/table sequence so
// section relationships can be inspected from the source syllabi.

const fs = require("node:fs");
const path = require("node:path");
const AdmZip = require("adm-zip");
const { XMLParser } = require("fast-xml-parser");

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  preserveOrder: true,
  removeNSPrefix: true,
  trimValues: false,
});

function nodeText(node) {
  if (node === null || node === undefined) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (typeof node !== "object") return "";
  const parts = [];
  if (Object.prototype.hasOwnProperty.call(node, "#text")) parts.push(String(node["#text"]));
  for (const [key, value] of Object.entries(node)) {
    if (key === "#text" || key === ":@") continue;
    parts.push(nodeText(value));
  }
  return parts.join("");
}

function childEntries(node, key) {
  const entries = [];
  const visit = value => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") {
      if (value[key] !== undefined) entries.push(value[key]);
      for (const [childKey, child] of Object.entries(value)) {
        if (childKey !== key && childKey !== ":@" && childKey !== "#text") visit(child);
      }
    }
  };
  visit(node);
  return entries;
}

function clean(text) {
  return String(text ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function paragraphInfo(paragraph) {
  const style = paragraph?.pPr?.style?.[0]?.["@_val"] ?? "";
  return {
    style: String(style),
    text: clean(nodeText(paragraph)).slice(0, 1500),
  };
}

function tableInfo(table) {
  const rows = childEntries(table, "tr");
  const normalizedRows = rows.map(row =>
    childEntries(row, "tc")
      .map(cell => clean(nodeText(cell)).slice(0, 260))
      .filter(Boolean),
  );
  return { rowCount: rows.length, rows: normalizedRows };
}

function inspect(file) {
  const xml = new AdmZip(file).readAsText("word/document.xml");
  const parsed = parser.parse(xml);
  const document = childEntries(parsed, "document")[0] ?? {};
  const body = childEntries(document, "body")[0] ?? {};
  const sequence = [];
  const children = Array.isArray(body) ? body : [body];

  for (const child of children) {
    if (child.p !== undefined) sequence.push({ type: "p", ...paragraphInfo(child.p) });
    else if (child.tbl !== undefined) sequence.push({ type: "table", table: tableInfo(child.tbl) });
    else {
      const paragraph = childEntries(child, "p")[0];
      const table = childEntries(child, "tbl")[0];
      if (paragraph) sequence.push({ type: "p", ...paragraphInfo(paragraph) });
      else if (table) sequence.push({ type: "table", table: tableInfo(table) });
    }
  }
  return { file: path.basename(file), sequence };
}

const files = process.argv.slice(2);
for (const file of files) {
  const result = inspect(file);
  console.log(`\n${"=".repeat(80)}\n${result.file}\n${"=".repeat(80)}`);
  let lastHeading = null;
  result.sequence.forEach(item => {
    if (item.type === "p") {
      if (!item.text) return;
      const likelyHeading =
        item.style.match(/heading|title/i) ||
        /^[IVX]+\.|^[A-Z][A-Z0-9 .,&/()-]{6,}$/.test(item.text) ||
        /RUBRIC|COURSE|PROGRAM|LEARNING|ALIGNMENT|GRADING|ASSESSMENT|REFERENCES|REQUIREMENTS|CONTINUOUS/i.test(item.text);
      if (likelyHeading) {
        lastHeading = item.text.slice(0, 180);
        console.log(`\n## ${lastHeading}`);
      } else if (lastHeading) {
        console.log(`  prose: ${item.text.slice(0, 350)}`);
      }
      return;
    }
    console.log(`  TABLE rows=${item.table.rowCount}`);
    item.table.rows.slice(0, 4).forEach((row, index) => {
      console.log(`   r${index}: ${row.join(" | ").slice(0, 1300)}`);
    });
    if (item.table.rowCount > 4) console.log(`   ... ${item.table.rowCount - 4} more rows`);
  });
}
