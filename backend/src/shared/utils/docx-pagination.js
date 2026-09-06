const AdmZip = require("adm-zip");

/**
 * Injects standard OOXML keep-together pagination properties into a filled
 * DOCX, tuned to the measured behavior of the two renderers:
 *
 * - <w:cantSplit/> on every table row. LibreOffice honors it (rows move
 *   whole); x2t ignores it for tall rows, which keeps its current natural
 *   row-splitting behavior intact.
 * - <w:tblHeader/> on first rows → a table that continues on the next page
 *   repeats its header row (honored by both renderers).
 * - <w:keepNext/> ONLY on paragraphs carrying anchored drawings (formula
 *   textboxes) and on first-row cell paragraphs. Anchored blocks travel with
 *   their section; a header row is never orphaned at a page bottom.
 *   Deliberately NOT on arbitrary headings: x2t honors those chains, which
 *   pulls whole sections across pages and cascades layout shifts onto later
 *   sections (measured regression).
 *
 * No explicit page breaks are inserted — the renderer fits content when it
 * fits and moves only the smallest unit that doesn't. This generalizes the
 * former hard-coded "break before VIII. GRADING SYSTEM" normalizer rule:
 * anchored sections are detected by structure (drawing presence), not name.
 *
 * Idempotent: existing properties are detected and not duplicated, so the
 * pass may run on the same buffer repeatedly.
 */

function splitTopLevel(fragment, tag) {
  const open = `<${tag}`;
  const close = `</${tag}>`;
  const out = [];
  let i = 0;
  while (i < fragment.length) {
    const start = fragment.indexOf(open, i);
    if (start === -1) break;
    const after = fragment[start + open.length];
    if (after !== ">" && after !== " " && after !== "/") {
      i = start + open.length;
      continue;
    }
    let depth = 0;
    let j = start;
    let end = -1;
    while (j < fragment.length) {
      const o = fragment.indexOf(open, j);
      const c = fragment.indexOf(close, j);
      if (c === -1) break;
      const oValid = o !== -1 && o < c && (fragment[o + open.length] === ">" || fragment[o + open.length] === " ");
      if (oValid) {
        depth += 1;
        j = o + open.length;
      } else {
        depth -= 1;
        j = c + close.length;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }
    if (end === -1) break;
    out.push({ start, end, xml: fragment.slice(start, end) });
    i = end;
  }
  return out;
}

// Nested tables (inside textboxes inside tables) are spanned by their
// ancestor fragment — processing both would splice overlapping ranges with
// stale offsets and corrupt the document.
function distinctFragments(frags) {
  return frags.filter((f) => !frags.some((g) => g !== f && g.start <= f.start && g.end >= f.end));
}

// keepNext + keepLines: keepNext binds a paragraph to the one that follows
// (rows to each other, anchors to their section); keepLines stops a wrapped
// cell paragraph from splitting mid-paragraph — x2t does exactly that when
// only keepNext is present (measured "HERE]" fragment at a page boundary).
// Both must follow pStyle in pPr (OOXML child order); insert there when
// pStyle is present, otherwise right after the pPr open tag.
function addKeepProps(pXml, { keepNext = true } = {}) {
  const props = keepNext ? "<w:keepNext/><w:keepLines/>" : "<w:keepLines/>";
  if (pXml.includes("<w:keepLines/>")) return pXml;
  if (keepNext && pXml.includes("<w:keepNext/>")) return pXml;
  const pOpen = /<w:p(?:\s[^>]*)?>/.exec(pXml);
  if (!pOpen) return pXml;
  const afterOpen = pOpen.index + pOpen[0].length;
  if (pXml.startsWith("<w:pPr>", afterOpen)) {
    const pprStart = afterOpen + 7;
    const styleMatch = /^<w:pStyle\s[^>]*\/>/.exec(pXml.slice(pprStart));
    const at = styleMatch ? pprStart + styleMatch[0].length : pprStart;
    return pXml.slice(0, at) + props + pXml.slice(at);
  }
  return pXml.slice(0, afterOpen) + `<w:pPr>${props}</w:pPr>` + pXml.slice(afterOpen);
}

function addTrPrChild(trXml, element, { afterOpen, beforeClose }) {
  if (trXml.includes(element)) return trXml;
  if (trXml.includes("<w:trPr>")) {
    if (afterOpen) return trXml.replace("<w:trPr>", `<w:trPr>${element}`);
    return trXml.replace("</w:trPr>", `${element}</w:trPr>`);
  }
  const trOpen = /<w:tr(?:\s[^>]*)?>/.exec(trXml);
  if (!trOpen) return trXml;
  const at = trOpen.index + trOpen[0].length;
  return trXml.slice(0, at) + `<w:trPr>${afterOpen ? element : ""}${beforeClose && !afterOpen ? element : ""}</w:trPr>` + trXml.slice(at);
}

function patchRow(rowXml, { isFirstRow = false, isLastRow = false } = {}) {
  let out = rowXml;
  out = addTrPrChild(out, "<w:cantSplit/>", { afterOpen: true });
  if (isFirstRow) {
    out = addTrPrChild(out, "<w:tblHeader/>", { beforeClose: true });
  }
  // keepNext on cell paragraphs binds a row to the one that follows. x2t
  // ignores cantSplit (measured: it splits tall rows line-by-line), but it
  // DOES honor keepNext — chaining every non-final row makes page breaks
  // fall on row boundaries instead of mid-cell, which is the visible
  // "crampled table" defect. Renderers still split chained tables that are
  // taller than a page (keep rules are best-effort, like Word).
  if (!isLastRow) {
    const cellParas = distinctFragments(splitTopLevel(out, "w:p")).sort((a, b) => a.start - b.start);
    for (const cp of cellParas.reverse()) {
      const patched = addKeepProps(cp.xml);
      if (patched !== cp.xml) out = out.slice(0, cp.start) + patched + out.slice(cp.end);
    }
  } else {
    // The final row cannot chain forward — keepLines alone still prevents a
    // mid-paragraph split of its cell content at the boundary.
    const cellParas = distinctFragments(splitTopLevel(out, "w:p")).sort((a, b) => a.start - b.start);
    for (const cp of cellParas.reverse()) {
      const patched = addKeepProps(cp.xml, { keepNext: false });
      if (patched !== cp.xml) out = out.slice(0, cp.start) + patched + out.slice(cp.end);
    }
  }
  return out;
}

function patchTable(tblXml) {
  const rows = distinctFragments(splitTopLevel(tblXml, "w:tr")).sort((a, b) => a.start - b.start);
  let out = tblXml;
  for (const row of rows.reverse()) {
    const patched = patchRow(row.xml, {
      isFirstRow: row === rows[rows.length - 1],
      isLastRow: row === rows[0],
    });
    if (patched !== row.xml) out = out.slice(0, row.start) + patched + out.slice(row.end);
  }
  return out;
}

// Tables nested inside a paragraph live in anchored textboxes. Renderers
// (x2t measured) silently drop the rows of a textbox table that straddles a
// page boundary — the header repeats on the next page but the body rows are
// clipped away. Such tables must never split: chain every row to the next
// with keepNext (standard Word "keep table on one page" technique) so the
// renderer starts the whole table on the next page instead.
function patchTextboxTable(tblXml) {
  // Same semantics as patchTable — nested (textbox) tables additionally
  // cannot rely on tblHeader repetition rendering correctly, but the row
  // chain applies identically.
  const rows = distinctFragments(splitTopLevel(tblXml, "w:tr")).sort((a, b) => a.start - b.start);
  let out = tblXml;
  for (const row of rows.reverse()) {
    const patched = patchRow(row.xml, {
      isFirstRow: row === rows[rows.length - 1],
      isLastRow: row === rows[0],
    });
    if (patched !== row.xml) out = out.slice(0, row.start) + patched + out.slice(row.end);
  }
  return out;
}

function applyKeepTogetherPagination(buffer) {
  try {
    const zip = new AdmZip(buffer);
    const docEntry = zip.getEntry("word/document.xml");
    if (!docEntry) return buffer;
    const xml = zip.readAsText("word/document.xml");
    const bodyStart = xml.indexOf("<w:body>");
    const bodyEnd = xml.lastIndexOf("</w:body>");
    if (bodyStart === -1 || bodyEnd === -1) return buffer;
    const head = xml.slice(0, bodyStart + 8);
    const body = xml.slice(bodyStart + 8, bodyEnd);
    const tail = xml.slice(bodyEnd);

    const children = distinctFragments(
      splitTopLevel(body, "w:p").concat(splitTopLevel(body, "w:tbl")),
    ).sort((a, b) => a.start - b.start);

    let outBody = "";
    let pos = 0;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i];
      outBody += body.slice(pos, child.start);
      let patched = child.xml;
      if (child.xml.startsWith("<w:tbl")) {
        patched = patchTable(child.xml);
      } else {
        // keepNext ONLY on anchor-bearing paragraphs: an anchored drawing
        // (e.g. grading-formula textboxes) must travel with its section.
        // Do NOT bind arbitrary headings to their tables — x2t honors those
        // chains, which pulls whole sections across pages and cascades
        // layout shifts onto later sections (measured regression).
        if (child.xml.includes("<mc:AlternateContent") || child.xml.includes("<wp:anchor")) {
          patched = addKeepProps(child.xml);
        }
        // Textbox tables nested in this paragraph must be atomic (see
        // patchTextboxTable) — they cannot straddle a page boundary.
        const nestedTables = splitTopLevel(patched, "w:tbl");
        for (const t of nestedTables.reverse()) {
          const pt = patchTextboxTable(t.xml);
          if (pt !== t.xml) patched = patched.slice(0, t.start) + pt + patched.slice(t.end);
        }
      }
      outBody += patched;
      pos = child.end;
    }
    outBody += body.slice(pos);

    let finalXml = head + outBody + tail;
    // Rows of tables nested inside textboxes never pass through patchTable —
    // give them the same atomicity with document-wide idempotent sweeps.
    finalXml = finalXml.replace(/(<w:tr(?:\s[^>]*)?>)(?!<w:trPr>)/g, "$1<w:trPr><w:cantSplit/></w:trPr>");
    finalXml = finalXml.replace(/<w:trPr>(?!<w:cantSplit\/>)/g, "<w:trPr><w:cantSplit/>");

    zip.deleteFile("word/document.xml");
    zip.addFile("word/document.xml", Buffer.from(finalXml, "utf8"));
    return zip.toBuffer();
  } catch (err) {
    console.error("applyKeepTogetherPagination error:", err?.message);
    return buffer;
  }
}

module.exports = {
  applyKeepTogetherPagination,
};
