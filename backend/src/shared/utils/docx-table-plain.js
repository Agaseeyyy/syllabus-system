const AdmZip = require("adm-zip");

// Word table styles can bold cells through conditional formatting
// (tblStylePr firstRow/firstCol/lastRow/lastCol with an rPr bold) that is
// activated by the table's tblLook flags. No run in the document carries an
// explicit <w:b> — the bold appears only at render time (measured: the CMU
// grading table renders header row + criteria column bold through x2t even
// though its XML has zero bold runs, matching the dean's original form).
// Filled documents must render plain, so we stamp direct <w:b w:val="false"/>
// on every run inside such a table that has no explicit bold of its own:
// direct formatting wins over style inheritance, while authored bold,
// banding shading, and borders stay untouched.

const BOLD_TRUE_RE = /<w:b(?=[\s>/])(?![^>]*w:val="(?:false|0|none)")/;
const ANY_BOLD_RE = /<w:b(?=[\s>/])/;
const CONDITIONAL_TYPES = {
  firstRow: "w:firstRow",
  firstCol: "w:firstColumn",
  lastRow: "w:lastRow",
  lastCol: "w:lastColumn",
};

function isFlagOn(attrs, name) {
  const m = attrs.match(new RegExp(`${name}="([^"]*)"`));
  if (!m) return false;
  return m[1] === "1" || m[1] === "true" || m[1] === "on";
}

// styleId -> Set of conditional types whose rPr declares bold.
function collectConditionalBoldStyles(stylesXml) {
  const result = new Map();
  const styleRe = /<w:style w:type="table"[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g;
  let sm;
  while ((sm = styleRe.exec(stylesXml)) !== null) {
    const [, styleId, body] = sm;
    const boldTypes = new Set();
    const condRe = /<w:tblStylePr w:type="([^"]+)">([\s\S]*?)<\/w:tblStylePr>/g;
    let cm;
    while ((cm = condRe.exec(body)) !== null) {
      const [, type, block] = cm;
      if (type in CONDITIONAL_TYPES && /<w:rPr>/.test(block) && BOLD_TRUE_RE.test(block)) {
        boldTypes.add(type);
      }
    }
    if (boldTypes.size > 0) result.set(styleId, boldTypes);
  }
  return result;
}

// Balanced <w:tbl> spans (tables nest); returns [{start, end, inner}] where
// inner is the content between the outer tags.
function findTableSpans(xml) {
  const spans = [];
  const stack = [];
  const tokenRe = /<w:tbl>|<\/w:tbl>/g;
  let m;
  while ((m = tokenRe.exec(xml)) !== null) {
    if (m[0] === "<w:tbl>") {
      stack.push(m.index);
    } else if (stack.length > 0) {
      const start = stack.pop();
      spans.push({ start, end: m.index + m[0].length, inner: { start: start + 7, end: m.index } });
    }
  }
  return spans;
}

function tableOwnProps(xml, span) {
  const head = xml.slice(span.inner.start, span.inner.end);
  const tblPrMatch = head.match(/<w:tblPr>[\s\S]*?<\/w:tblPr>/);
  const tblPr = tblPrMatch ? tblPrMatch[0] : "";
  const styleId = (tblPr.match(/<w:tblStyle w:val="([^"]+)"/) || [])[1] ?? null;
  const lookMatch = tblPr.match(/<w:tblLook[^>]*\/>/);
  return { styleId, lookAttrs: lookMatch ? lookMatch[0] : "" };
}

// Runs of `region` that are not inside any nested table span.
function runReplacements(xml, region, nestedSpans) {
  const edits = [];
  const runRe = /<w:r(?:\s[^>]*)?>(?:(?!<\/w:r>)[\s\S])*<\/w:r>/g;
  let m;
  while ((m = runRe.exec(xml.slice(region.start, region.end))) !== null) {
    const abs = region.start + m.index;
    if (nestedSpans.some((s) => s.inner.start <= abs && abs < s.inner.end)) continue;
    const run = m[0];
    const rPrMatch = run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    if (rPrMatch && ANY_BOLD_RE.test(rPrMatch[0])) continue; // explicit bold state (true or false): leave alone
    if (rPrMatch) {
      const patched = rPrMatch[0].replace(
        /(<w:rPr>)(<w:rStyle[^>]*\/>)?(<w:rFonts[^>]*\/>)?/,
        "$1$2$3<w:b w:val=\"false\"/>",
      );
      edits.push({ start: abs + rPrMatch.index, end: abs + rPrMatch.index + rPrMatch[0].length, text: patched });
    } else {
      const openLen = run.match(/^<w:r(?:\s[^>]*)?>/)[0].length;
      edits.push({ start: abs + openLen, end: abs + openLen, text: "<w:rPr><w:b w:val=\"false\"/></w:rPr>" });
    }
  }
  return edits;
}

function applyEdits(xml, edits) {
  if (edits.length === 0) return xml;
  edits.sort((a, b) => b.start - a.start);
  let out = xml;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

function neutralizeTableConditionalBold(buffer) {
  try {
    const zip = new AdmZip(buffer);
    const docEntry = zip.getEntry("word/document.xml");
    const stylesEntry = zip.getEntry("word/styles.xml");
    if (!docEntry || !stylesEntry) return buffer;

    const stylesXml = stylesEntry.getData().toString("utf8");
    const conditionalStyles = collectConditionalBoldStyles(stylesXml);
    if (conditionalStyles.size === 0) return buffer;

    let docXml = docEntry.getData().toString("utf8");
    const spans = findTableSpans(docXml);
    const edits = [];
    for (const span of spans) {
      const { styleId, lookAttrs } = tableOwnProps(docXml, span);
      const boldTypes = styleId ? conditionalStyles.get(styleId) : null;
      if (!boldTypes) continue;
      const active = [...boldTypes].filter((t) => isFlagOn(lookAttrs, CONDITIONAL_TYPES[t]));
      if (active.length === 0) continue;
      const nested = spans.filter((s) => s.inner.start >= span.inner.start && s.inner.end <= span.inner.end && s !== span);
      edits.push(...runReplacements(docXml, span.inner, nested));
    }
    if (edits.length === 0) return buffer;

    docXml = applyEdits(docXml, edits);
    zip.deleteFile("word/document.xml");
    zip.addFile("word/document.xml", Buffer.from(docXml, "utf8"));
    return zip.toBuffer();
  } catch (err) {
    console.error("[docx-table-plain] error:", err?.message);
    return buffer;
  }
}

module.exports = { neutralizeTableConditionalBold };
