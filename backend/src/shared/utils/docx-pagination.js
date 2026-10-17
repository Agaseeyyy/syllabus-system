const AdmZip = require("adm-zip");
const { splitTopLevel } = require("./xml-fragment");

/**
 * Prevent ordinary table rows from splitting without changing authored table
 * positioning, paragraph spacing, or paragraph keep rules. In x2t, adding
 * keepLines to every data-cell paragraph creates gaps and shifts later sections.
 * Existing cantSplit values, including explicit false, belong to the template.
 */
function patchRow(rowXml) {
  // Nested tables have their own row properties. Process them independently so
  // their cantSplit values do not stand in for the containing row's properties.
  let out = rowXml;
  const nestedTables = splitTopLevel(out, "w:tbl");
  for (const table of nestedTables.reverse()) {
    out = out.slice(0, table.start) + patchTable(table.xml) + out.slice(table.end);
  }
  // A layout row containing another table must flow across pages. Its inner
  // data rows still receive keep-together protection independently.
  if (nestedTables.length) return out;

  const rowOpen = /^<w:tr(?:\s[^>]*)?>/.exec(out);
  if (!rowOpen) return out;
  const at = rowOpen[0].length;
  const properties = /^(\s*)<w:trPr\b([^>]*?)(?:\/\s*>|>([\s\S]*?)<\/w:trPr>)/.exec(out.slice(at));
  if (properties) {
    if (/<w:cantSplit\b/.test(properties[3] ?? "")) return out;
    const patched = `${properties[1]}<w:trPr${properties[2]}><w:cantSplit/>${properties[3] ?? ""}</w:trPr>`;
    return out.slice(0, at) + patched + out.slice(at + properties[0].length);
  }
  return out.slice(0, at) + "<w:trPr><w:cantSplit/></w:trPr>" + out.slice(at);
}

function patchTable(tableXml) {
  let out = tableXml;
  for (const row of splitTopLevel(out, "w:tr").reverse()) {
    out = out.slice(0, row.start) + patchRow(row.xml) + out.slice(row.end);
  }
  return out;
}

function applyKeepTogetherPagination(buffer) {
  try {
    const zip = new AdmZip(buffer);
    const entry = zip.getEntry("word/document.xml");
    if (!entry) return buffer;
    const xml = entry.getData().toString("utf8");
    let out = xml;
    for (const table of splitTopLevel(xml, "w:tbl").reverse()) {
      out = out.slice(0, table.start) + patchTable(table.xml) + out.slice(table.end);
    }
    if (out === xml) return buffer;
    zip.updateFile("word/document.xml", Buffer.from(out, "utf8"));
    return zip.toBuffer();
  } catch (err) {
    console.error("applyKeepTogetherPagination error:", err?.message);
    return buffer;
  }
}

module.exports = { applyKeepTogetherPagination };
