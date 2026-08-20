const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");
const PizZip = require("pizzip");
const { removeBlocks } = require("./block-utils");
const { applyLoops } = require("./loop-applicator");
const { generateTaggedStructure } = require("./structure");
const { applyVariables, applyRangeVariables } = require("./variable-applicator");
const { escapeXml } = require("./xml-text-replacer");
const { TEMPLATE_COMPILED_SUFFIX } = require("../utils/constants");

// applyTagsToDocx output depends only on (file, mtime, structure), not on the
// sample data — so it is cached on disk. Repeated sample previews (which only
// change locked/default values) skip the ~1.6s re-tag entirely. Disk cache
// keeps process RAM flat.
const TAG_CACHE_DIR = path.join(os.tmpdir(), "syllabus-tag-cache");

async function applyTagsToDocx(filePath, classification) {
  const mtimeMs = fs.statSync(filePath).mtimeMs;
  const signature = JSON.stringify({
    v: classification.variables ?? [],
    l: classification.loops ?? [],
    r: classification.removeBlocks ?? [],
  });
  const key = crypto
    .createHash("sha256")
    .update(`${path.resolve(filePath)}:${mtimeMs}:${signature}`)
    .digest("hex");
  const cachePath = path.join(TAG_CACHE_DIR, `${key}.docx`);

  if (fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }

  const content = fs.readFileSync(filePath, "binary");
  const zip = new PizZip(content);
  const documentFile = zip.files["word/document.xml"];
  if (!documentFile) {
    throw new Error("DOCX is missing word/document.xml");
  }

  let xml = documentFile.asText();
  const colPositions = detectSignatureTabStops(xml);
  xml = applyVariables(xml, classification.variables ?? []);
  xml = normalizeTitleBlockAlignment(xml);
  xml = normalizeSignatureBlockAlignment(xml, colPositions);
  xml = normalizeSectionBreaks(xml);
  xml = removeBlocks(xml, classification.removeBlocks ?? []);
  xml = applyLoops(xml, classification.loops ?? []);
  xml = applyRangeVariables(xml, classification.variables ?? []);

  zip.file("word/document.xml", xml);

  const buffer = zip.generate({ type: "nodebuffer" });
  try {
    fs.mkdirSync(TAG_CACHE_DIR, { recursive: true });
    fs.writeFileSync(cachePath, buffer);
  } catch {
    // Best-effort cache; never fail the request over it.
  }
  return buffer;
}

function buildCompiledPath(originalPath) {
  const parsed = path.parse(originalPath);
  return path.join(parsed.dir, `${parsed.name}${TEMPLATE_COMPILED_SUFFIX}${parsed.ext}`);
}

function normalizeTitleBlockAlignment(xml) {
  const paragraphs = xml.split(/(?=<w:p\b)/);

  // Find the paragraph containing "SYLLABUS" (case-insensitive) near the document front-matter
  const syllabusIdx = paragraphs.findIndex((p, idx) => {
    if (idx > 120) return false;
    const text = p.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    return /^SYLLABUS$/i.test(text) || /\bSYLLABUS\b/i.test(text);
  });

  if (syllabusIdx === -1) return xml;

  // Collect the title block: SYLLABUS, In, Course Title, Semester/Academic Year
  const titleBlockIndices = [syllabusIdx];
  for (let j = syllabusIdx + 1; j < Math.min(paragraphs.length, syllabusIdx + 6); j++) {
    const text = paragraphs[j].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (/^(?:1\.|I\.)|\bCOURSE\s+INFORMATION\b/i.test(text)) break;
    titleBlockIndices.push(j);
  }

  if (titleBlockIndices.length === 0) return xml;

  // Find the anchor paragraph that has jc="center" and an indent
  let anchorInd = "";
  for (const idx of titleBlockIndices) {
    const ppr = paragraphs[idx].match(/<w:pPr>([\s\S]*?)<\/w:pPr>/)?.[1] || "";
    if (/<w:jc\s+w:val="center"/.test(ppr) && /<w:ind\s/.test(ppr)) {
      anchorInd = ppr.match(/<w:ind\s[^>]*\/>/)?.[0] || "";
      break;
    }
  }

  if (!anchorInd) {
    for (const idx of titleBlockIndices) {
      const ppr = paragraphs[idx].match(/<w:pPr>([\s\S]*?)<\/w:pPr>/)?.[1] || "";
      if (/<w:ind\s/.test(ppr)) {
        anchorInd = ppr.match(/<w:ind\s[^>]*\/>/)?.[0] || "";
        break;
      }
    }
  }

  for (const idx of titleBlockIndices) {
    let p = paragraphs[idx];
    const pprMatch = p.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
    if (!pprMatch) continue;
    let newPpr = pprMatch[1];

    if (anchorInd) {
      if (/<w:ind\s/.test(newPpr)) {
        newPpr = newPpr.replace(/<w:ind\s[^>]*\/>/, anchorInd);
      } else {
        newPpr += anchorInd;
      }
    }

    if (!/<w:jc\s/.test(newPpr)) {
      newPpr += '<w:jc w:val="center"/>';
    } else {
      newPpr = newPpr.replace(/<w:jc\s+w:val="[^"]*"/, '<w:jc w:val="center"');
    }

    // Strip solely leading whitespace at paragraph start (before first word), preserving spaces between words/runs
    p = stripParagraphLeadingWhitespace(p);

    paragraphs[idx] = p.replace(/<w:pPr>([\s\S]*?)<\/w:pPr>/, `<w:pPr>${newPpr}</w:pPr>`);
  }

  return paragraphs.join("");
}

function stripParagraphLeadingWhitespace(pXml) {
  return pXml.replace(/(<w:pPr>[\s\S]*?<\/w:pPr>)([\s\S]*)/, (m, pPr, body) => {
    let seenText = false;
    const newBody = body.replace(/<w:r\b[\s\S]*?<\/w:r>/g, (r) => {
      if (seenText) return r;
      const tMatch = r.match(/<w:t\b([^>]*)>([\s\S]*?)<\/w:t>/);
      if (!tMatch) return r;
      const tContent = tMatch[2];
      if (/^\s+$/.test(tContent)) {
        return "";
      }
      if (/^\s+/.test(tContent)) {
        const trimmed = tContent.replace(/^\s+/, "");
        seenText = true;
        return r.replace(/<w:t\b([^>]*)>[\s\S]*?<\/w:t>/, `<w:t$1>${trimmed}</w:t>`);
      }
      seenText = true;
      return r;
    });
    return pPr + newBody;
  });
}

const TBL_OPEN_RE = /<w:tbl/g;
const TBL_CLOSE_RE = /<\/w:tbl>/g;

function tableDepth(paragraphs, idx) {
  let depth = 0;
  for (let k = 0; k < idx; k += 1) {
    depth += countMatches(paragraphs[k], TBL_OPEN_RE) - countMatches(paragraphs[k], TBL_CLOSE_RE);
  }
  return depth;
}

function countMatches(chunk, re) {
  return (chunk.match(re) || []).length;
}

function normalizeSectionBreaks(xml) {
  // Check if there is a floating drawing on page 1 with cy > 4000000 (~4.5 inches)
  const hasPage1FloatingSidebar = /<wp:anchor\b[\s\S]*?cy="([4-9]\d{6}|\d{8,})"/.test(xml);
  if (!hasPage1FloatingSidebar) return xml;

  const paras = xml.split(/(?=<w:p\b)/);
  let pastFirstSection = false;

  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    if (p.includes("<w:drawing>")) continue;

    const tMatches = [...p.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join("").trim();
    if (!tMatches) continue;

    const isHeading = /^(?:[I|V|X\d]+|\d+)\.\s+/i.test(tMatches) || looksLikeSectionHeading(tMatches);
    if (isHeading) {
      if (!pastFirstSection) {
        pastFirstSection = true;
        continue;
      }

      if (/<w:pageBreakBefore\b/.test(p)) break;

      let newP;
      if (/<w:pPr\b/.test(p)) {
        newP = p.replace(/<w:pPr\b([^>]*)>/, '<w:pPr$1><w:pageBreakBefore/>');
      } else {
        newP = p.replace(/^<w:p\b([^>]*)>/, '<w:p$1><w:pPr><w:pageBreakBefore/></w:pPr>');
      }
      paras[i] = newP;
      break;
    }
  }

  return paras.join("");
}

/**
 * Aligns the signature block: "Prepared By", "Reviewed", "Approved" labels, names, and titles.
 *
 * Handles both:
 * 1. Table-based signatures (e.g. labels in a tabbed paragraph followed by a 3-column table):
 *    Calculates exact tab stops from the table's grid and indentation so the labels align with the columns.
 * 2. Paragraph-based signatures (labels, names, titles in consecutive tabbed paragraphs):
 *    Normalizes tab stops and indents across all lines so columns start at identical positions.
 */
function normalizeSignatureBlockAlignment(xml, sigInfo) {
  const { col2: col2Pos, col3: col3Pos, firstLine } = sigInfo || {
    col2: 5760,
    col3: 11520,
    firstLine: 720,
  };
  const paras = xml.split(/(?=<w:p\b)/);

  // Find the signature block start — a paragraph containing multiple tabbed signature labels near the bottom.
  const startIdx = paras.findIndex((p, idx) => {
    if (idx < Math.max(0, paras.length - 25)) return false;
    const t = getParagraphText(p);
    const tabCount = (p.match(/<w:tab\b/g) || []).length;
    const colonCount = (t.match(/:/g) || []).length;
    return tabCount >= 1 && colonCount >= 2;
  });
  if (startIdx === -1) return xml;

  // If table-based, only the label paragraph needs tab stop normalization matching the table
  if (sigInfo?.isTable) {
    paras[startIdx] = rebuildSignatureParagraph(
      paras[startIdx],
      col2Pos,
      col3Pos,
      firstLine,
    );
    return paras.join("");
  }

  // Collect the signature paragraphs (labels, names, titles) for paragraph-based signature blocks.
  const blockIdxs = [];
  for (let i = startIdx; i < Math.min(paras.length, startIdx + 12); i++) {
    const text = getParagraphText(paras[i]);
    if (i > startIdx && looksLikeSectionHeading(text)) break;
    const hasTabs = /<w:tab\s*\/>/.test(paras[i]);
    const hasSigTags = /\{prepared_by_|\{reviewed_|\{approved_/i.test(text);
    const hasLabels = /prepared\s*by|reviewed|approved/i.test(text);
    if (!hasTabs && !hasSigTags && !hasLabels) continue;
    blockIdxs.push(i);
  }

  for (const idx of blockIdxs) {
    paras[idx] = rebuildSignatureParagraph(
      paras[idx],
      col2Pos,
      col3Pos,
      firstLine,
    );
  }

  return paras.join("");
}

/**
 * Builds a normalized <w:pPr> for a signature paragraph.
 * All signature paragraphs get the same paragraph properties so they align identically.
 */
function buildSignatureParagraphProperties(col2Pos, col3Pos, firstLine = 720) {
  return [
    "<w:pPr>",
    '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>',
    `<w:ind w:firstLine="${firstLine}"/>`,
    "<w:tabs>",
    `<w:tab w:val="left" w:pos="${col2Pos}"/>`,
    `<w:tab w:val="left" w:pos="${col3Pos}"/>`,
    "</w:tabs>",
    "</w:pPr>",
  ].join("");
}

/**
 * Rebuilds a single signature paragraph to have exact 3-column alignment.
 *
 * 1. Splits the paragraph body into runs and bookmarks.
 * 2. Splits mixed tab/text runs (e.g. <w:r><w:tab/><w:t>Reviewed:</w:t></w:r>)
 *    into separate <w:tab/> + <w:t> runs.
 * 3. Splits elements into columns by <w:tab/> boundaries.
 * 4. Rebuilds with normalized pPr and exactly one <w:r><w:tab/></w:r> between each column.
 */
function rebuildSignatureParagraph(pXml, col2Pos, col3Pos, firstLine = 720) {
  // Replace pPr with normalized version.
  const normalizedPpr = buildSignatureParagraphProperties(
    col2Pos,
    col3Pos,
    firstLine,
  );
  const fixedPpr = pXml.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, normalizedPpr);

  // Extract the body elements (runs, bookmarks, etc.) between </w:pPr> and </w:p>.
  const bodyMatch = fixedPpr.match(/<w:pPr>[\s\S]*?<\/w:pPr>([\s\S]*?)<\/w:p>/);
  if (!bodyMatch) return fixedPpr;
  const body = bodyMatch[1];

  // Split body into runs, broken down so each <w:tab/> is a separate element.
  const elements = [];
  const elementRe = /(<w:r\b[^>]*>[\s\S]*?<\/w:r>|<w:bookmarkStart\b[^>]*\/>|<w:bookmarkEnd\b[^>]*\/>|<w:proofErr\b[^>]*\/>|<w:permStart\b[^>]*\/>|<w:permEnd\b[^>]*\/>|<w:commentRangeStart\b[^>]*\/>|<w:commentRangeEnd\b[^>]*\/>)/g;
  let match;
  while ((match = elementRe.exec(body)) !== null) {
    elements.push(...splitTabRuns(match[1]));
  }

  // Group elements into text segments (each segment = consecutive non-tab elements).
  const segments = [];
  let currentSegment = [];
  for (const el of elements) {
    if (isPureTabRun(el)) {
      if (currentSegment.length > 0) {
        segments.push(currentSegment);
        currentSegment = [];
      }
    } else {
      currentSegment.push(el);
    }
  }
  if (currentSegment.length > 0) segments.push(currentSegment);

  // Merge into exactly 3 columns matching the labels row.
  // Source templates often have extra tab-separated text within a column
  // (e.g. "Program Chair" TAB ", BSIT" both belong to column 2).
  let columns;
  if (segments.length === 3) {
    columns = segments;
  } else if (segments.length > 3) {
    columns = [
      segments[0],
      segments.slice(1, -1).flat(),
      segments[segments.length - 1],
    ];
  } else {
    return fixedPpr;
  }

  // Rebuild: col1 + <w:r><w:tab/></w:r> + col2 + <w:r><w:tab/></w:r> + col3.
  const tabRun = "<w:r><w:tab/></w:r>";
  const newBody = [columns[0], tabRun, columns[1], tabRun, columns[2]].flat().join("");

  return fixedPpr.replace(/<w:pPr>[\s\S]*?<\/w:pPr>[\s\S]*?<\/w:p>/, () => {
    return normalizedPpr + newBody + "</w:p>";
  });
}

/** True if this run is a pure tab separator — no <w:t> text content */
function isPureTabRun(runXml) {
  return /<w:tab\s*\/>/.test(runXml) && !/<w:t\b/.test(runXml);
}

/**
 * Splits a run that contains <w:tab/> inside <w:t> into separate runs.
 * E.g. <w:r><w:rPr/><w:t>Reviewed:</w:t></w:r> — no tab, keep as-is.
 *      <w:r><w:rPr/><w:tab/><w:t>Reviewed:</w:t></w:r> — has tab before text, split.
 *
 * Returns an array of one or more run strings.
 */
function splitTabRuns(runXml) {
  // Pure tab run with no text — just collapse to a standard form.
  if (isPureTabRun(runXml)) {
    return ["<w:r><w:tab/></w:r>"];
  }

  // Check if this run has <w:tab/> inside <w:t> — if so, it's a text run with an
  // embedded tab. We don't need to split this — just return as-is.
  const hasTabInsideText = /<w:t\b[^>]*>[^<]*<w:tab\s*\/>[^<]*<\/w:t>/.test(runXml);
  if (hasTabInsideText) {
    // This is a mixed run where tab is inside text content — keep as-is.
    return [runXml];
  }

  // No tab at all — just return.
  if (!/<w:tab\s*\/>/.test(runXml)) {
    return [runXml];
  }

  // Run has <w:tab/> in the run body but before <w:t> — this is a leading-tab
  // mixed run. Split into a tab separator and the original text run.
  // E.g. <w:r><w:rPr/><w:tab/><w:t>Reviewed:</w:t></w:r>
  //   → <w:r><w:tab/></w:r> + <w:r><w:rPr/><w:t>Reviewed:</w:t></w:r>

  const textOnly = runXml.replace(/<w:tab\s*\/>/, "");

  // If removing the tab leaves text, return tab + text.
  if (textOnly.includes("<w:t")) {
    const tabRun = "<w:r><w:tab/></w:r>";
    return [tabRun, textOnly];
  }

  // No text left — just a tab run.
  return ["<w:r><w:tab/></w:r>"];
}

function getParagraphText(paragraphXml) {
  if (!paragraphXml) return "";
  const texts = [];
  const textRe = /<w:t[^>]*>([^<]*)<\/w:t>/g;
  let tm;
  while ((tm = textRe.exec(paragraphXml)) !== null) texts.push(tm[1]);
  return texts.join("").trim();
}

/**
 * Derives the 3-column tab stop positions from the signature block's labels paragraph
 * ("Prepared By: / Reviewed: / Approved:").
 *
 * Uses the original paragraph's tab counts and the document's defaultTabStop to reproduce
 * the positions the template author intended, without requiring font metrics.
 *
 * Formula:
 *   col2 = firstLine + (N1 + 1) × tabSize   (+1 accounts for col1 text pushing past firstLine)
 *   col3 = col2    + N2         × tabSize
 */
function detectSignatureTabStops(xml) {
  const settings = xml.match(/<w:defaultTabStop\s+w:val="(\d+)"/)?.[1];
  const tabSize = settings ? parseInt(settings, 10) : 720;

  const chunks = xml.split(/(?=<w:p\b|<w:tbl\b)/);
  const tailStart = Math.max(0, chunks.length - 30);

  for (let i = tailStart; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk.startsWith("<w:p")) continue;

    const text = [...chunk.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]).join("");
    const tabCount = (chunk.match(/<w:tab\b/g) || []).length;
    const colonCount = (text.match(/:/g) || []).length;
    if (!(tabCount >= 1 && colonCount >= 2)) continue;

    // Check if the next non-empty chunk is a table (table-based signatures like new-template.docx)
    let nextTable = null;
    for (let j = i + 1; j < Math.min(chunks.length, i + 6); j++) {
      if (chunks[j].startsWith("<w:tbl")) {
        nextTable = chunks[j];
        break;
      }
      const pText = chunks[j].replace(/<[^>]+>/g, "").trim();
      if (pText) break;
    }

    if (nextTable) {
      const tblInd = parseInt(nextTable.match(/<w:tblInd\s+w:w="(\d+)"/)?.[1] ?? "0", 10);
      const gridCols = [...nextTable.matchAll(/<w:gridCol\s+w:w="(\d+)"/g)].map((m) => parseInt(m[1], 10));
      if (gridCols.length >= 2) {
        const firstLine = tblInd;
        const col2 = tblInd + gridCols[0];
        const col3 = col2 + gridCols[1];
        return { col2, col3, firstLine, isTable: true };
      }
    }

    const ppr = chunk.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
    const firstLine = parseInt(ppr.match(/w:firstLine="(\d+)"/)?.[1] ?? "720", 10);

    const runs = [...chunk.matchAll(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g)];
    let colIdx = 0;
    const tabCounts = [0, 0, 0];
    for (const run of runs) {
      const runTabs = (run[0].match(/<w:tab\s*\/>/g) || []).length;
      const tMatch = run[0].match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/);
      const runText = tMatch ? tMatch[1].trim() : "";

      tabCounts[colIdx] += runTabs;
      if (runText.includes(":")) {
        colIdx = Math.min(colIdx + 1, 2);
      }
    }

    const N1 = tabCounts[1];
    const N2 = tabCounts[2];
    const col2 = firstLine + N1 * tabSize;
    const col3 = col2 + N2 * tabSize;
    return { col2, col3, firstLine, isTable: false };
  }

  // Fallback: equal thirds of the text area.
  const pgSz = xml.match(/<w:pgSz\b[^>]*\/>/)?.[0] ?? "";
  const pgMar = xml.match(/<w:pgMar\b[^>]*\/>/)?.[0] ?? "";
  const w = parseInt(pgSz.match(/w:w="(\d+)"/)?.[1] ?? "12240", 10);
  const left = parseInt(pgMar.match(/w:left="(\d+)"/)?.[1] ?? "1440", 10);
  const right = parseInt(pgMar.match(/w:right="(\d+)"/)?.[1] ?? "1440", 10);
  const textWidth = w - left - right;
  return {
    col2: Math.round(textWidth / 3),
    col3: Math.round((textWidth / 3) * 2),
    firstLine: 720,
    isTable: false,
  };
}

function looksLikeSectionHeading(text) {
  if (!text || text.length > 60 || text.length < 3) return false;
  if (/\{[#/]?[\w]+\}/.test(text)) return false;
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (!letters) return false;
  const uppercase = text.replace(/[^A-Z]/g, "").length;
  if (uppercase / letters.length > 0.55) return true;
  return /^[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*$/.test(text.trim());
}

module.exports = {
  applyTagsToDocx,
  buildCompiledPath,
  generateTaggedStructure,
  escapeXml,
  normalizeTitleBlockAlignment,
  normalizeSignatureBlockAlignment,
  getParagraphText,
};