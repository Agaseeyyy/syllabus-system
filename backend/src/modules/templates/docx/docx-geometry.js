const JSZip = require("jszip");

function decodeXmlEntities(value) {
  return String(value ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

// Extract the raw text of every <w:t> inside an XML fragment.
function textOfFragment(fragment) {
  let out = "";
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>/g;
  let m;
  while ((m = re.exec(fragment))) {
    out += m[1] === undefined ? "\t" : decodeXmlEntities(m[1]);
  }
  return out;
}

// Split fragment into top-level <tag>...</tag> chunks (depth-aware).
function splitTopLevel(fragment, tag) {
  const open = `<${tag}`;
  const close = `</${tag}>`;
  const out = [];
  let i = 0;
  while (i < fragment.length) {
    const start = fragment.indexOf(open, i);
    if (start === -1) break;
    // must be a real tag boundary (<w:tr> vs <w:trPr>)
    const after = fragment[start + open.length];
    if (after !== ">" && after !== " " && after !== "/") {
      i = start + open.length;
      continue;
    }
    if (fragment.startsWith("<w:tbl", start) && tag === "w:tc") {
      // nested tables inside cells are handled by recursion below
    }
    let depth = 0;
    let j = start;
    let end = -1;
    while (j < fragment.length) {
      const o = fragment.indexOf(open, j);
      const c = fragment.indexOf(close, j);
      if (c === -1) break;
      const oValid =
        o !== -1 && o < c && (fragment[o + open.length] === ">" || fragment[o + open.length] === " ");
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

function parseNumPr(paragraphXml) {
  const m = /<w:numPr>([\s\S]*?)<\/w:numPr>/.exec(paragraphXml);
  if (!m) return null;
  const numId = /<w:numId\s+w:val="(\d+)"/.exec(m[1]);
  const ilvl = /<w:ilvl\s+w:val="(\d+)"/.exec(m[1]);
  return { numId: numId ? Number(numId[1]) : null, ilvl: ilvl ? Number(ilvl[1]) : 0 };
}

// Parse one <w:tc> into { gridSpan, vMerge, text }.
function parseCell(cellXml) {
  const gs = /<w:gridSpan\s+w:val="(\d+)"/.exec(cellXml);
  const vm = /<w:vMerge(?:\s+w:val="([^"]+)")?\s*\/?>/.exec(cellXml);
  let vMerge = null;
  if (vm) vMerge = vm[1] === undefined || vm[1] === "" ? "continue" : vm[1];
  return {
    gridSpan: gs ? Number(gs[1]) : 1,
    vMerge,
    text: textOfFragment(cellXml).trim(),
  };
}

// Derive label regions from raw merge info.
// A region starts at a cell with vMerge "restart" and extends over consecutive
// rows whose same-column cell is vMerge "continue".
function deriveLabelRegions(grid, texts) {
  const regions = [];
  if (!grid.length) return regions;
  const colCount = Math.max(...grid.map((row) => row.reduce((s, c) => s + c.gridSpan, 0)));
  const textAt = (r, c) => {
    if (!Array.isArray(texts) || !texts[r]) return "";
    return String(texts[r][c] ?? "");
  };
  for (let c = 0; c < colCount; c += 1) {
    let r = 0;
    while (r < grid.length) {
      const cell = grid[r][c];
      if (cell && cell.vMerge === "restart") {
        let end = r;
        while (
          end + 1 < grid.length &&
          grid[end + 1][c] &&
          grid[end + 1][c].vMerge === "continue"
        ) {
          end += 1;
        }
        if (end > r) {
          regions.push({ col: c, rowStart: r, rowEnd: end, text: textAt(r, c) });
        }
        r = end + 1;
      } else {
        r += 1;
      }
    }
  }
  return regions;
}

// Parse all top-level body tables of word/document.xml.
function parseTables(bodyXml) {
  const tblFrags = splitTopLevel(bodyXml, "w:tbl");
  return tblFrags.map((frag, index) => {
    const rows = splitTopLevel(frag.xml, "w:tr").map((rowFrag) => {
      const cells = splitTopLevel(rowFrag.xml, "w:tc").map((cellFrag) => parseCell(cellFrag.xml));
      return cells;
    });
    return { xmlIndex: index, rows };
  });
}

// Walk direct children of <w:body>: only top-level w:p and w:tbl.
function walkBodyChildren(bodyXml) {
  const out = [];
  const P_OPEN = "<w:p", P_CLOSE = "</w:p>", T_OPEN = "<w:tbl>", T_CLOSE = "</w:tbl>";
  const isOpenP = (xml, idx) => {
    const after = xml[idx + 4];
    return after === ">" || after === " " || after === "/";
  };
  let i = 0;
  while (i < bodyXml.length) {
    let pStart = -1;
    let scan = i;
    while (scan !== -1 && scan < bodyXml.length) {
      pStart = bodyXml.indexOf(P_OPEN, scan);
      if (pStart === -1) break;
      if (isOpenP(bodyXml, pStart)) break;
      scan = pStart + 4;
    }
    const tIdx = bodyXml.indexOf(T_OPEN, i);
    const hasTbl = tIdx !== -1;
    if (!hasTbl && pStart === -1) break;
    if (hasTbl && (pStart === -1 || tIdx < pStart)) {
      let depth = 0;
      let j = tIdx;
      let end = bodyXml.length;
      while (j < bodyXml.length) {
        const o = bodyXml.indexOf(T_OPEN, j);
        const c = bodyXml.indexOf(T_CLOSE, j);
        if (c === -1) break;
        if (o !== -1 && o < c) {
          depth += 1;
          j = o + T_OPEN.length;
        } else {
          depth -= 1;
          j = c + T_CLOSE.length;
          if (depth === 0) {
            end = j;
            break;
          }
        }
      }
      out.push({ kind: "tbl", start: tIdx, end });
      i = end;
    } else {
      // self-closing empty paragraph
      if (bodyXml.startsWith("/>", pStart + 4)) {
        out.push({ kind: "p", start: pStart, end: pStart + 6, xml: "<w:p/>" });
        i = pStart + 6;
        continue;
      }
      let depth = 0;
      let j = pStart;
      let end = bodyXml.length;
      while (j < bodyXml.length) {
        let o = bodyXml.indexOf(P_OPEN, j);
        while (o !== -1 && !isOpenP(bodyXml, o)) o = bodyXml.indexOf(P_OPEN, o + 4);
        const c = bodyXml.indexOf(P_CLOSE, j);
        if (c === -1) break;
        if (o !== -1 && o < c) {
          depth += 1;
          j = o + 4;
        } else {
          depth -= 1;
          j = c + P_CLOSE.length;
          if (depth === 0) {
            end = j;
            break;
          }
        }
      }
      out.push({ kind: "p", start: pStart, end, xml: bodyXml.slice(pStart, end) });
      i = end;
    }
  }
  return out;
}

// Parse only direct body paragraphs (excludes table-cell and nested content).
function parseParagraphs(bodyXml) {
  return walkBodyChildren(bodyXml)
    .filter((child) => child.kind === "p")
    .map((child) => {
      const numPr = parseNumPr(child.xml);
      return { text: textOfFragment(child.xml).trim(), autoNumbered: Boolean(numPr), numPr };
    });
}

async function extractDocxGeometry(filePath) {
  const { readFile } = require("fs").promises;
  const content = await readFile(filePath);
  const data = await JSZip.loadAsync(content);
  const docXml = data.file("word/document.xml");
  if (!docXml) {
    return { ok: false, reason: "word/document.xml missing" };
  }
  const xml = await docXml.async("string");
  const bodyStart = xml.indexOf("<w:body>");
  const bodyEnd = xml.lastIndexOf("</w:body>");
  const bodyXml = bodyStart === -1 ? xml : xml.slice(bodyStart + 8, bodyEnd);

  const tables = parseTables(bodyXml).map((t) => {
    const grid = t.rows.map((cells) =>
      cells.map((c) => ({ gridSpan: c.gridSpan, vMerge: c.vMerge }))
    );
    const texts = t.rows.map((cells) => cells.map((c) => c.text));
    const colCount = grid.length
      ? Math.max(...grid.map((row) => row.reduce((s, c) => s + c.gridSpan, 0)))
      : 0;
    return {
      xmlIndex: t.xmlIndex,
      rowCount: grid.length,
      colCount,
      grid,
      texts,
      labelRegions: deriveLabelRegions(grid, texts),
    };
  });

  const paragraphs = parseParagraphs(bodyXml);
  return { ok: true, tables, paragraphs };
}

const normalizeForMatch = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Ordered two-pointer alignment of docbuilder table sections to XML tables.
// Docbuilder hides some layout tables, so positions cannot be used directly.
function alignTableGeometry(dbSections, xmlTables) {
  let xi = 0;
  return dbSections.map((sec) => {
    let found = -1;
    for (let k = xi; k < xmlTables.length; k += 1) {
      if (xmlTables[k].rowCount === sec.rows) {
        found = k;
        break;
      }
    }
    if (found === -1) return null;
    const t = xmlTables[found];
    xi = found + 1;
    return {
      grid: t.grid,
      labelRegions: t.labelRegions,
      texts: t.texts,
      colDrift: t.colCount !== sec.cols,
      xmlIndex: t.xmlIndex,
    };
  });
}

// Attach numbering flags to ordered docbuilder paragraph sections by text match.
function alignParagraphNumbering(dbParagraphs, xmlParagraphs) {
  let xi = 0;
  return dbParagraphs.map((sec) => {
    const target = normalizeForMatch(sec.fullText ?? sec.text);
    if (!target) return null;
    for (let k = xi; k < xmlParagraphs.length; k += 1) {
      const cand = normalizeForMatch(xmlParagraphs[k].text);
      if (!cand) continue;
      if (cand === target || (target.length > 20 && (cand.includes(target) || target.includes(cand)))) {
        xi = k + 1;
        return xmlParagraphs[k].autoNumbered ? xmlParagraphs[k].numPr : null;
      }
    }
    return null;
  });
}

module.exports = {
  extractDocxGeometry,
  alignTableGeometry,
  alignParagraphNumbering,
  deriveLabelRegions,
};
