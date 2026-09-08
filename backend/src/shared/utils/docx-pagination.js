const AdmZip = require("adm-zip");

/**
 * Add standard OOXML keep-together pagination properties to a filled DOCX.
 * These properties match the measured behavior of both renderers:
 *
 * - <w:cantSplit/> on every table row. LibreOffice keeps rows intact.
 *   x2t ignores this tag for tall rows, which preserves natural row splits.
 * - <w:tblHeader/> on first rows. Multi-page tables repeat the header row.
 * - <w:keepNext/> only on paragraphs with anchored drawings and first-row cells.
 *   Anchored blocks stay with their section. Header rows do not appear alone at page bottoms.
 *   Do not add this tag to arbitrary headings. Chained headings in x2t cause layout shifts.
 *
 * The renderer moves only the smallest unit that does not fit on the page.
 * The system detects anchored sections by structure instead of name.
 *
 * This function is idempotent. Existing properties are not duplicated.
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

// Ancestor fragments contain nested tables.
// Processing both would cause overlapping edits and corrupt the document.
function distinctFragments(frags) {
  return frags.filter((f) => !frags.some((g) => g !== f && g.start <= f.start && g.end >= f.end));
}

// keepNext binds a paragraph to the next paragraph.
// keepLines prevents a wrapped cell paragraph from splitting across pages.
// In x2t, keepNext without keepLines causes broken paragraph fragments at page boundaries.
// Both elements must follow pStyle in pPr to satisfy OOXML schema rules.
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

function ensureParagraphSpacing(pXml, minBeforeDxa = 240, afterDxa = 120) {
  const pOpen = /<w:p(?:\s[^>]*)?>/.exec(pXml);
  if (!pOpen) return pXml;
  const afterOpen = pOpen.index + pOpen[0].length;

  if (pXml.includes("<w:spacing")) {
    return pXml.replace(/<w:spacing\b([^>]*?)(\/?>)/, (match, attrs, close) => {
      const beforeMatch = /w:before="(\d+)"/.exec(attrs);
      const afterMatch = /w:after="(\d+)"/.exec(attrs);
      const curBefore = beforeMatch ? parseInt(beforeMatch[1], 10) : 0;
      const curAfter = afterMatch ? parseInt(afterMatch[1], 10) : 0;
      if (curBefore >= minBeforeDxa && curAfter >= afterDxa) {
        return match;
      }
      let clean = attrs;
      if (curBefore < minBeforeDxa) clean = clean.replace(/\bw:before="\d+"/g, "").trim();
      if (curAfter < afterDxa) clean = clean.replace(/\bw:after="\d+"/g, "").trim();
      const beforeAttr = curBefore < minBeforeDxa ? ` w:before="${minBeforeDxa}"` : "";
      const afterAttr = curAfter < afterDxa ? ` w:after="${afterDxa}"` : "";
      const sep = clean ? " " : "";
      return `<w:spacing${beforeAttr}${afterAttr}${sep}${clean}${close}`;
    });
  }

  if (pXml.startsWith("<w:pPr>", afterOpen)) {
    const pprStart = afterOpen + 7;
    return pXml.slice(0, pprStart) + `<w:spacing w:before="${minBeforeDxa}" w:after="${afterDxa}"/>` + pXml.slice(pprStart);
  }

  return pXml.slice(0, afterOpen) + `<w:pPr><w:spacing w:before="${minBeforeDxa}" w:after="${afterDxa}"/></w:pPr>` + pXml.slice(afterOpen);
}

function addPageBreakBefore(pXml) {
  const pOpen = /<w:p(?:\s[^>]*)?>/.exec(pXml);
  if (!pOpen) return pXml;
  const afterOpen = pOpen.index + pOpen[0].length;
  if (pXml.includes("<w:pageBreakBefore")) return pXml;

  if (pXml.startsWith("<w:pPr>", afterOpen)) {
    const pprStart = afterOpen + 7;
    return pXml.slice(0, pprStart) + "<w:pageBreakBefore/>" + pXml.slice(pprStart);
  }

  return pXml.slice(0, afterOpen) + "<w:pPr><w:pageBreakBefore/></w:pPr>" + pXml.slice(afterOpen);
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
  // keepNext on cell paragraphs binds a row to the next row.
  // x2t ignores cantSplit, but honors keepNext.
  // Chaining non-final rows forces page breaks between rows instead of inside cells.
  // Renderers still split chained tables that exceed page height.
  if (!isLastRow) {
    const cellParas = distinctFragments(splitTopLevel(out, "w:p")).sort((a, b) => a.start - b.start);
    for (const cp of cellParas.reverse()) {
      const patched = addKeepProps(cp.xml);
      if (patched !== cp.xml) out = out.slice(0, cp.start) + patched + out.slice(cp.end);
    }
  } else {
    // The final row cannot chain forward.
    // keepLines prevents mid-paragraph splits in cell content.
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

// Tables in paragraphs reside in anchored text boxes.
// When a text box table crosses a page boundary, renderers can drop table rows.
// Chain every row with keepNext so the renderer moves the whole table to the next page.
function patchTextboxTable(tblXml) {
  // Apply the same row-chaining logic to nested text box tables.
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
    let prevWasTable = false;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i];
      outBody += body.slice(pos, child.start);
      let patched = child.xml;
      if (child.xml.startsWith("<w:tbl")) {
        patched = patchTable(child.xml);
        prevWasTable = true;
      } else {
        const isHeading = /(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\.\s+[A-Z]/i.test(patched);
        const hasText = /<w:t(?:\s[^>]*)?>\s*[^<\s]/.test(patched);
        const isRubricHeading = /COURSE ASSESSMENT MEASURES/i.test(patched);

        // 1. Spacing after tables: if a paragraph immediately follows a table,
        // or is a major Roman-numeral section heading, ensure it has at least
        // 12pt (240 dxa) space before and 6pt (120 dxa) space after so headings
        // never touch or stack onto the bottom table border.
        if (isHeading || (prevWasTable && hasText)) {
          patched = ensureParagraphSpacing(patched, 240, 120);
        }

        // 2. Course Assessment Measures (Rubrics): ensure pageBreakBefore so rubrics
        // start cleanly on a new page instead of colliding with floating formula text boxes.
        if (isRubricHeading && !patched.includes("<w:pageBreakBefore")) {
          patched = addPageBreakBefore(patched);
        }

        // Apply keepNext only to paragraphs with anchored elements.
        // Do not bind arbitrary headings to tables, because x2t causes cascade layout shifts.
        if (child.xml.includes("<mc:AlternateContent") || child.xml.includes("<wp:anchor")) {
          patched = addKeepProps(child.xml);
        }
        // Text box tables nested in this paragraph must stay on one page.
        const nestedTables = splitTopLevel(patched, "w:tbl");
        for (const t of nestedTables.reverse()) {
          const pt = patchTextboxTable(t.xml);
          if (pt !== t.xml) patched = patched.slice(0, t.start) + pt + patched.slice(t.end);
        }
        if (hasText) {
          prevWasTable = false;
        }
      }
      outBody += patched;
      pos = child.end;
    }
    outBody += body.slice(pos);

    let finalXml = head + outBody + tail;
    // Ensure all nested text box rows have cantSplit properties.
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
