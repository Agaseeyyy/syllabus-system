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

function getDocxDefaultFont(docxPath) {
  try {
    const zip = new AdmZip(docxPath);
    const docEntry = zip.getEntry("word/document.xml");
    const stylesEntry = zip.getEntry("word/styles.xml");
    if (!docEntry) return null;
    const doc = docEntry.getData().toString("utf8");
    const styles = stylesEntry ? stylesEntry.getData().toString("utf8") : "";

    // 1. Dominant font actually rendered in the body, weighted by text length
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

    // 2. Fallback: font of the most-used paragraph style in the body
    const pStyleVals = (doc.match(/<w:pStyle w:val="([^"]+)"/g) || [])
      .map((x) => x.match(/w:val="([^"]+)"/)[1]);
    const psCounts = {};
    for (const v of pStyleVals) psCounts[v] = (psCounts[v] || 0) + 1;
    const topStyle = Object.entries(psCounts).sort((a, b) => b[1] - a[1])[0];
    if (topStyle) {
      const f = getStyleFont(styles, topStyle[0]);
      if (f) return f;
    }

    // 3. Normal style, then docDefaults
    const normal = styles.match(
      /<w:style\b[^>]*\bw:styleId="Normal"[^>]*>[\s\S]*?<\/w:style>/i,
    );
    if (normal) {
      const rf = normal[0].match(/<w:rFonts[^>]*>/);
      if (rf) {
        const f = fontOf(rf[0]);
        if (f) return f;
      }
    }
    const dd = styles.match(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/i);
    if (dd) {
      const rf = dd[0].match(/<w:rFonts[^>]*>/);
      if (rf) {
        const f = fontOf(rf[0]);
        if (f) return f;
      }
    }

    return null;
  } catch {
    return null;
  }
}

function setDocxDefaultFont(buffer, font = null) {
  try {
    const targetFont = font || getDocxDefaultFont(buffer) || "Arial";
    const zip = new AdmZip(buffer);
    const entry = zip.getEntry("word/styles.xml");
    if (!entry) return buffer;
    let xml = entry.getData().toString("utf8");

    const rFonts = `<w:rFonts w:ascii="${targetFont}" w:hAnsi="${targetFont}" w:cs="${targetFont}"/>`;

    // 1. Update or inject <w:rPrDefault> in <w:docDefaults>
    const existing = xml.match(/<w:rPrDefault\b[^>]*>([\s\S]*?)<\/w:rPrDefault>/i);
    if (existing) {
      let block = existing[0];
      if (/<w:rFonts\b[^>]*\/?>/i.test(block)) {
        block = block.replace(/<w:rFonts\b[^>]*\/?>/i, rFonts);
      } else if (/<w:rPr\b[^>]*>/i.test(block)) {
        block = block.replace(/<w:rPr\b[^>]*>/i, `<w:rPr>${rFonts}`);
      } else {
        block = block.replace(/<w:rPr\b[^>]*\/>/i, `<w:rPr>${rFonts}</w:rPr>`);
      }
      xml = xml.replace(existing[0], block);
    } else {
      const newRPrDefault = `<w:rPrDefault><w:rPr>${rFonts}</w:rPr></w:rPrDefault>`;
      const dd = xml.match(/<w:docDefaults\b[^>]*>/i);
      if (dd) {
        xml = xml.replace(dd[0], `${dd[0]}${newRPrDefault}`);
      } else {
        xml = xml.replace(/<\/w:styles>/i, `${newRPrDefault}</w:styles>`);
      }
    }

    // 2. Update or inject font in Normal paragraph style if present
    xml = xml.replace(
      /(<w:style\b[^>]*\bw:styleId="Normal"[^>]*>[\s\S]*?)(<\/w:style>)/i,
      (match, p1, p2) => {
        if (/<w:rFonts\b[^>]*\/?>/i.test(p1)) {
          return p1.replace(/<w:rFonts\b[^>]*\/?>/i, rFonts) + p2;
        }
        if (/<w:rPr\b[^>]*>/i.test(p1)) {
          return p1.replace(/<w:rPr\b[^>]*>/i, `<w:rPr>${rFonts}`) + p2;
        }
        return p1 + `<w:rPr>${rFonts}</w:rPr>` + p2;
      },
    );

    // 3. Update or inject font in TableNormal style if present
    xml = xml.replace(
      /(<w:style\b[^>]*\bw:styleId="TableNormal"[^>]*>[\s\S]*?)(<\/w:style>)/i,
      (match, p1, p2) => {
        if (/<w:rFonts\b[^>]*\/?>/i.test(p1)) {
          return p1.replace(/<w:rFonts\b[^>]*\/?>/i, rFonts) + p2;
        }
        if (/<w:rPr\b[^>]*>/i.test(p1)) {
          return p1.replace(/<w:rPr\b[^>]*>/i, `<w:rPr>${rFonts}`) + p2;
        }
        return p1 + `<w:rPr>${rFonts}</w:rPr>` + p2;
      },
    );

    zip.deleteFile("word/styles.xml");
    zip.addFile("word/styles.xml", Buffer.from(xml, "utf8"));
    return zip.toBuffer();
  } catch {
    return buffer;
  }
}

module.exports = { getDocxDefaultFont, setDocxDefaultFont };
