/**
 * Makes uploaded DOCX tables render correctly in OnlyOffice. Layer 1 invariants run on every upload. Layer 2 moves a table into the column beside a side panel.
 * A side panel is a tall graphic pinned to the page; a paragraph-anchored one and a grid that spans the text body are not candidates. See the two guards in applyLayer2.
 * A plain OnlyOffice re-save keeps the original layout. So this code edits document.xml directly.
 */
const AdmZip = require("adm-zip");

const EMU_PER_TWIP = 635;
const SIDEBAR_MIN_HEIGHT_TWIPS = 4000; // ~7cm: tall enough to collide with flow tables
const SIDEBAR_CLEAR_GAP_TWIPS = 120;
const SIDEBAR_CLEAR_SLACK_TWIPS = 200;
const MIN_ROOM_TO_SHIFT_TWIPS = 2000;
// A grid authored this close to the text width is a full-width block, not a
// right-column block that drifted left.
const FULL_WIDTH_SLACK_TWIPS = 240;
// Vertical positions taken relative to these are fixed to the page, so the
// graphic is standing page furniture. "paragraph" is not: see the sidebar filter.
const PAGE_ANCHORED_VERTICAL_MODES = new Set(["page", "margin"]);

/**
 * Scans top-level <w:tbl> elements with a depth counter. A regex would stop at
 * the close tag of a nested table and truncate the fragment.
 */
function findTopLevelTables(xml) {
  const tables = [];
  const tokens = /<w:tbl>|<\/w:tbl>/g;
  let depth = 0;
  let openStart = -1;
  let m;
  while ((m = tokens.exec(xml)) !== null) {
    if (m[0] === "<w:tbl>") {
      if (depth === 0) openStart = m.index;
      depth += 1;
    } else {
      depth -= 1;
      if (depth === 0 && openStart !== -1) {
        tables.push({ start: openStart, end: m.index + m[0].length, body: xml.slice(openStart, m.index + m[0].length) });
        openStart = -1;
      }
    }
  }
  return tables;
}

function analyzeDocxLayout(xml) {
  const sect = /<w:sectPr[\s\S]*?<\/w:sectPr>/.exec(xml)?.[0] ?? "";
  const num = (key, d) => {
    const m = new RegExp(`<w:${key} w:w="(-?\\d+)"`).exec(sect);
    return m ? parseInt(m[1], 10) : d;
  };
  const bodyWidth = num("pgSz", 18720) - num("pgMar", 720) - num("pgMar", 720);

  // Tables inside drawings/textboxes are governed by the drawing itself.
  const protectedSpans = [];
  for (const m of xml.matchAll(
    /<wp:anchor[\s\S]*?<\/wp:anchor>|<w:txbxContent>[\s\S]*?<\/w:txbxContent>/g,
  )) {
    protectedSpans.push([m.index, m.index + m[0].length]);
  }

  const sidebars = [];
  for (const m of xml.matchAll(/<wp:anchor[\s\S]*?<\/wp:anchor>/g)) {
    const block = m[0];
    if (!block.includes('behindDoc="1"')) continue;
    const pos = /<wp:positionH relativeFrom="(?:column|margin)"><wp:posOffset>(-?\d+)<\/wp:posOffset>/.exec(block);
    const vert = /<wp:positionV relativeFrom="([^"]+)"/.exec(block);
    const ext = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(block);
    if (!pos || !ext) continue;
    // A paragraph-anchored graphic travels with the paragraph that carries it, so
    // which band of the layout it covers is a rendering result this parser cannot
    // see: the first table after its anchor may be several pages down. Only a
    // panel pinned to the page is reliably beside the flow that follows it.
    if (!vert || !PAGE_ANCHORED_VERTICAL_MODES.has(vert[1])) continue;
    const left = Math.floor(parseInt(pos[1], 10) / EMU_PER_TWIP);
    const width = Math.floor(parseInt(ext[1], 10) / EMU_PER_TWIP);
    const height = Math.floor(parseInt(ext[2], 10) / EMU_PER_TWIP);
    if (height >= SIDEBAR_MIN_HEIGHT_TWIPS) {
      sidebars.push({ anchorEnd: m.index + m[0].length, left, right: left + width });
    }
  }

  const tables = [];
  for (const { start, body } of findTopLevelTables(xml)) {
    if (protectedSpans.some(([s, e]) => s <= start && start < e)) continue;
    const text = [...body.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)]
      .map((x) => x[1])
      .join(" ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .slice(0, 40);
    const grid = [...body.matchAll(/<w:gridCol w:w="(\d+)"/g)].map((g) => parseInt(g[1], 10));
    const ind = /<w:tblInd w:w="(-?\d+)"/.exec(body);
    const w = /<w:tblW w:w="(-?\d+)" w:type="(\w+)"/.exec(body);
    tables.push({
      index: tables.length,
      start,
      body,
      preview: text,
      gridSum: grid.reduce((a, b) => a + b, 0),
      indent: ind ? parseInt(ind[1], 10) : 0,
      hasIndentNode: Boolean(ind),
      width: w ? parseInt(w[1], 10) : 0,
      widthType: w ? w[2] : null,
      floating: body.includes("<w:tblpPr"),
    });
  }

  return { bodyWidth, sidebars, tables };
}

/** The first flow table after a sidebar's anchor is Layer 2's only candidate. */
function bindSidebarCandidates(sidebars, tables) {
  for (const sidebar of sidebars) {
    const first = tables.find((t) => t.start > sidebar.anchorEnd) ?? null;
    sidebar.firstTableStart = first ? first.start : null;
  }
}

/** Flow that starts inside a page-pinned panel's band and is not already clear of it. */
function collidesWithSidebar(table, sidebar) {
  return (
    table.indent < sidebar.right - SIDEBAR_CLEAR_SLACK_TWIPS &&
    table.indent < sidebar.left + sidebar.right
  );
}

/**
 * A grid authored to span the text body was never meant to sit beside a panel, and
 * moving it would shrink it to whatever is left. The overlap there is the author's
 * layout, not a broken table.
 */
function fillsTextBody(table, bodyWidth) {
  return table.gridSum > 0 && table.indent + table.gridSum + FULL_WIDTH_SLACK_TWIPS >= bodyWidth;
}

function detectLayoutIssues(xml) {
  const { bodyWidth, sidebars, tables } = analyzeDocxLayout(xml);
  bindSidebarCandidates(sidebars, tables);
  const floatingTables = [];
  const autoWidthTables = [];
  const oversizedTables = [];
  const sidebarOverlaps = [];

  for (const table of tables) {
    if (table.floating) floatingTables.push({ table: table.index, preview: table.preview });
    if (table.widthType === "auto" && table.gridSum > 0) {
      autoWidthTables.push({ table: table.index, preview: table.preview });
    }
    if (table.gridSum > 0 && table.indent + table.gridSum > bodyWidth) {
      oversizedTables.push({ table: table.index, indent: table.indent, width: table.gridSum, limit: bodyWidth });
    }
  }

  // Layer 2 moves only the first table after the anchor. Later tables at x=0
  // sit on other pages, so they are not overlaps.
  for (const sidebar of sidebars) {
    const firstAfterAnchor = tables.find((table) => table.start === sidebar.firstTableStart) ?? null;
    if (firstAfterAnchor && collidesWithSidebar(firstAfterAnchor, sidebar) && !fillsTextBody(firstAfterAnchor, bodyWidth)) {
      sidebarOverlaps.push({
        drawingSpan: [sidebar.left, sidebar.right],
        table: firstAfterAnchor.index,
        tableIndent: firstAfterAnchor.indent,
        preview: firstAfterAnchor.preview,
      });
    }
  }

  const violations = { floatingTables, autoWidthTables, oversizedTables, sidebarOverlaps };
  const issueCount =
    floatingTables.length + autoWidthTables.length + oversizedTables.length + sidebarOverlaps.length;
  return { bodyWidthTwips: bodyWidth, tables: tables.length, violations, needsAutoFix: issueCount > 0 };
}

function setTableWidth(table, newWidth) {
  return table.replace(
    /(<w:tblW w:w=")\d+(" w:type="dxa")/,
    (g1, prefix, suffix) => `${prefix}${newWidth}${suffix}`,
  );
}

function rescaleTable(table, factor) {
  const w = /<w:tblW w:w="(\d+)" w:type="dxa"/.exec(table);
  if (w) table = setTableWidth(table, Math.max(1, Math.round(parseInt(w[1], 10) * factor)));
  table = table.replace(
    /<w:gridCol w:w="(\d+)"\/>/g,
    (g, cols) => `<w:gridCol w:w="${Math.max(1, Math.round(parseInt(cols, 10) * factor))}"/>`,
  );
  table = table.replace(
    /<w:tcW w:w="(\d+)" w:type="dxa"\/>/g,
    (g, cols) => `<w:tcW w:w="${Math.max(1, Math.round(parseInt(cols, 10) * factor))}" w:type="dxa"/>`,
  );
  return table;
}

function applyLayer1(table, bodyWidth) {
  // Rule 1: un-float. Centered floats keep centering via table justification.
  const pr = /<w:tblPr>[\s\S]*?<\/w:tblPr>/.exec(table)?.[0];
  if (pr) {
    let next = pr;
    const float = /<w:tblpPr [^/]*\/>/.exec(next);
    if (float) {
      const centered = next.includes('w:tblpXSpec="center"');
      next = next.replace(float[0], "");
      if (centered && !next.includes("<w:jc ")) {
        next = next.replace("</w:tblPr>", '<w:jc w:val="center"/></w:tblPr>');
      }
    }
    table = table.replace(pr, next);
  }
  // Rule 2: explicit width from the table's own grid + fixed layout.
  const gridSum = [...table.matchAll(/<w:gridCol w:w="(\d+)"/g)].reduce(
    (sum, g) => sum + parseInt(g[1], 10),
    0,
  );
  if (gridSum > 0) {
    const width = Math.min(gridSum, bodyWidth);
    if (/<w:tblW [^/]*\/>/.test(table)) {
      table = table.replace(/<w:tblW [^/]*\/>/, `<w:tblW w:w="${width}" w:type="dxa"/>`);
    } else {
      table = table.replace("</w:tblPr>", `<w:tblW w:w="${width}" w:type="dxa"/></w:tblPr>`);
    }
  }
  if (!table.includes("<w:tblLayout")) {
    table = table.replace("</w:tblPr>", '<w:tblLayout w:type="fixed"/></w:tblPr>');
  } else {
    table = table.replace('w:type="autofit"', 'w:type="fixed"');
  }
  // Rule 3: nothing overflows the text body.
  const ind = parseInt((/<w:tblInd w:w="(-?\d+)"/.exec(table) || [])[1] ?? "0", 10);
  if (gridSum > 0 && ind + gridSum > bodyWidth) {
    table = rescaleTable(table, (bodyWidth - ind) / gridSum);
  }
  return table;
}

function applyLayer2(table, tableMeta, sidebars, bodyWidth) {
  for (const sidebar of sidebars) {
    if (sidebar.consumed || sidebar.firstTableStart !== tableMeta.start) continue;
    if (!collidesWithSidebar(tableMeta, sidebar) || fillsTextBody(tableMeta, bodyWidth)) continue;
    sidebar.consumed = true;
    const newIndent = sidebar.right + SIDEBAR_CLEAR_GAP_TWIPS;
    const available = bodyWidth - newIndent;
    if (available < MIN_ROOM_TO_SHIFT_TWIPS) break;
    if (tableMeta.hasIndentNode) {
      table = table.replace(/<w:tblInd w:w="-?\d+"/, `<w:tblInd w:w="${newIndent}"`);
    } else {
      table = table.replace("</w:tblPr>", `<w:tblInd w:w="${newIndent}" w:type="dxa"/></w:tblPr>`);
    }
    const gridSum = [...table.matchAll(/<w:gridCol w:w="(\d+)"/g)].reduce(
      (sum, g) => sum + parseInt(g[1], 10),
      0,
    );
    if (gridSum > available) table = rescaleTable(table, available / gridSum);
    break;
  }
  return table;
}

/**
 * Normalizes a template DOCX buffer. Fixes table layout and moves overlapping tables.
 */
function normalizeDocxBuffer(buffer, { applyOverlapFix = true } = {}) {
  let zip;
  try {
    zip = new AdmZip(buffer);
  } catch {
    return { buffer, report: null, changed: false, error: "not-a-docx" };
  }
  const entry = zip.getEntry("word/document.xml");
  if (!entry) return { buffer, report: null, changed: false, error: "not-a-docx" };

  const xml = zip.readAsText(entry);
  const { bodyWidth, sidebars, tables } = analyzeDocxLayout(xml);
  bindSidebarCandidates(sidebars, tables);
  sidebars.forEach((sidebar) => (sidebar.consumed = false));

  const out = [];
  let pos = 0;
  for (const table of findTopLevelTables(xml)) {
    out.push(xml.slice(pos, table.start));
    pos = table.end;
    const meta = tables.find((t) => t.start === table.start);
    if (!meta) {
      out.push(table.body);
      continue;
    }
    let fixed = applyLayer1(table.body, bodyWidth);
    if (applyOverlapFix) fixed = applyLayer2(fixed, meta, sidebars, bodyWidth);
    out.push(fixed);
  }
  out.push(xml.slice(pos));
  const nextXml = out.join("");

  if (nextXml === xml) {
    return { buffer, report: detectLayoutIssues(xml), changed: false };
  }
  zip.updateFile(entry, Buffer.from(nextXml, "utf8"));
  return { buffer: zip.toBuffer(), report: detectLayoutIssues(nextXml), changed: true };
}

/** Detection-only entry: returns the report, or null when the file is not a DOCX. */
function detectDocxLayoutIssues(buffer) {
  try {
    const zip = new AdmZip(buffer);
    const entry = zip.getEntry("word/document.xml");
    if (!entry) return null;
    return detectLayoutIssues(zip.readAsText(entry));
  } catch {
    return null;
  }
}

module.exports = {
  analyzeDocxLayout,
  detectLayoutIssues,
  detectDocxLayoutIssues,
  normalizeDocxBuffer,
};
