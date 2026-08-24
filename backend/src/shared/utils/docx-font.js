"use strict";

const AdmZip = require("adm-zip");

function fontOf(rFontsTag) {
  const m =
    rFontsTag.match(/\bw:ascii="([^"]+)"/i) ||
    rFontsTag.match(/\bw:hAnsi="([^"]+)"/i) ||
    rFontsTag.match(/\bw:cs="([^"]+)"/i);
  return m ? m[1] : null;
}

function getStyleFont(stylesXml, styleId) {
  const re = new RegExp(
    `<w:style\\b[^>]*\\bw:styleId="${styleId}"[^>]*>[\\s\\S]*?<\\/w:style>`,
    "i",
  );
  const s = stylesXml.match(re);
  if (!s) return null;
  const rf = s[0].match(/<w:rFonts[^>]*>/);
  return rf ? fontOf(rf[0]) : null;
}

/**
 * Inspects a DOCX file to determine its primary font family.
 */
function getDocxDefaultFont(docxPath) {
  try {
    const zip = new AdmZip(docxPath);
    const docEntry = zip.getEntry("word/document.xml");
    const stylesEntry = zip.getEntry("word/styles.xml");
    if (!docEntry) return "Arial";
    const doc = docEntry.getData().toString("utf8");
    const styles = stylesEntry ? stylesEntry.getData().toString("utf8") : "";

    const runBlocks = doc.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g) || [];
    const weight = {};
    for (const run of runBlocks) {
      const rf = run.match(/<w:rFonts[^>]*>/);
      if (!rf) continue;
      const f = fontOf(rf[0]);
      if (!f) continue;
      const text = (run.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [])
        .map((t) => t.replace(/<[^>]+>/g, ""))
        .join("");
      weight[f] = (weight[f] || 0) + Math.max(1, text.length);
    }
    const ranked = Object.entries(weight).sort((a, b) => b[1] - a[1]);
    if (ranked.length) return ranked[0][0];

    const pStyleVals = (doc.match(/<w:pStyle w:val="([^"]+)"/g) || [])
      .map((x) => x.match(/w:val="([^"]+)"/)[1]);
    const psCounts = {};
    for (const v of pStyleVals) psCounts[v] = (psCounts[v] || 0) + 1;
    const topStyle = Object.entries(psCounts).sort((a, b) => b[1] - a[1])[0];
    if (topStyle) {
      const f = getStyleFont(styles, topStyle[0]);
      if (f) return f;
    }

    return "Arial";
  } catch {
    return "Arial";
  }
}

module.exports = {
  getDocxDefaultFont,
};
